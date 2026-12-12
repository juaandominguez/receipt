import { constants as fsConstants } from 'node:fs';
import { lstat, open, readFile, realpath } from 'node:fs/promises';
import path from 'node:path';
import { Worker } from 'node:worker_threads';
import picomatch from 'picomatch';
import type { Finding, Rule } from '@receipt/schema';
import type { Changes } from './git.js';

function inside(root: string, candidate: string): string | null {
  const absoluteRoot = path.resolve(root);
  const full = path.resolve(absoluteRoot, candidate);
  const relative = path.relative(absoluteRoot, full);
  return relative === '' ||
    (!relative.startsWith(`..${path.sep}`) && relative !== '..' && !path.isAbsolute(relative))
    ? full
    : null;
}

async function exists(root: string, candidate: string): Promise<boolean | null> {
  const full = inside(root, candidate);
  if (!full) return null;
  const absoluteRoot = path.resolve(root);
  try {
    const realRoot = await realpath(absoluteRoot);
    let probe = full;
    while (true) {
      try {
        const realTarget = await realpath(probe);
        const relative = path.relative(realRoot, realTarget);
        if (relative.startsWith(`..${path.sep}`) || relative === '..' || path.isAbsolute(relative))
          return null;
        return probe === full;
      } catch (error) {
        if ((error as NodeJS.ErrnoException).code !== 'ENOENT') return null;
        const parent = path.dirname(probe);
        if (parent === probe) return false;
        probe = parent;
      }
    }
  } catch {
    return null;
  }
}

function finding(
  rule: Rule,
  state: Finding['state'],
  message: string,
  evidence: Finding['evidence'] = [],
): Finding {
  return {
    ruleId: rule.id,
    source: rule.source,
    state,
    severity: rule.severity,
    message,
    evidence,
    confidence: 'deterministic',
  };
}

const REGEX_TIMEOUT_MS = 250;
const MAX_REGEX_LINES = 10_000;
const MAX_REGEX_LINE_LENGTH = 8_192;
const MAX_REGEX_INPUT_BYTES = 8 * 1024 * 1024;

interface RegexResult {
  matches?: number[];
  error?: string;
  timedOut?: boolean;
}

interface StructuralFile {
  file: string;
  content: string;
}

interface StructuralEvidence {
  file: string;
  line: number;
  text: string;
}

interface StructuralResult {
  matches: number;
  evidence: StructuralEvidence[];
  invalid: StructuralEvidence[];
}

const MAX_STRUCTURAL_FILES = 500;
const MAX_STRUCTURAL_FILE_BYTES = 2 * 1024 * 1024;
const MAX_STRUCTURAL_TOTAL_BYTES = 25 * 1024 * 1024;
const STRUCTURAL_TIMEOUT_MS = 10_000;
const SOURCE_EXTENSION = /\.(?:js|jsx|mjs|cjs|ts|tsx|mts|cts)$/iu;

async function readBounded(
  handle: Awaited<ReturnType<typeof open>>,
  maxBytes: number,
): Promise<Buffer> {
  const chunks: Buffer[] = [];
  let totalBytes = 0;
  while (totalBytes <= maxBytes) {
    const chunk = Buffer.alloc(Math.min(64 * 1024, maxBytes + 1 - totalBytes));
    const { bytesRead } = await handle.read(chunk, 0, chunk.byteLength, null);
    if (bytesRead === 0) break;
    chunks.push(chunk.subarray(0, bytesRead));
    totalBytes += bytesRead;
    if (totalBytes > maxBytes)
      throw new Error(`An in-scope source file exceeds ${maxBytes} bytes.`);
  }
  return Buffer.concat(chunks, totalBytes);
}

function evaluateRegex(pattern: string, flags: string, lines: string[]): Promise<RegexResult> {
  return new Promise((resolve) => {
    const worker = new Worker(new URL('../dist/regex-worker.js', import.meta.url), {
      workerData: { pattern, flags, lines },
    });
    let settled = false;
    const timeout = setTimeout(() => {
      if (settled) return;
      settled = true;
      void worker.terminate();
      resolve({ timedOut: true });
    }, REGEX_TIMEOUT_MS);
    const finish = (result: RegexResult): void => {
      if (settled) return;
      settled = true;
      clearTimeout(timeout);
      resolve(result);
    };
    worker.once('message', finish);
    worker.once('error', (error) => finish({ error: error.message }));
    worker.once('exit', (code) => {
      if (code !== 0) finish({ error: `Regex worker exited with code ${code}.` });
    });
  });
}

function evaluateStructural(
  mode: 'forbidden-import' | 'forbidden-call',
  files: StructuralFile[],
  targets: string[],
): Promise<StructuralResult | { error: string; timedOut?: boolean }> {
  return new Promise((resolve) => {
    const worker = new Worker(new URL('../dist/structural-worker.js', import.meta.url), {
      workerData: { mode, files, targets },
      resourceLimits: { maxOldGenerationSizeMb: 128, maxYoungGenerationSizeMb: 32, stackSizeMb: 8 },
    });
    let settled = false;
    const finish = (result: StructuralResult | { error: string; timedOut?: boolean }): void => {
      if (settled) return;
      settled = true;
      clearTimeout(timeout);
      resolve(result);
    };
    const timeout = setTimeout(() => {
      void worker.terminate();
      finish({ error: `Structural parsing exceeded ${STRUCTURAL_TIMEOUT_MS} ms.`, timedOut: true });
    }, STRUCTURAL_TIMEOUT_MS);
    worker.once('message', (result: StructuralResult) => finish(result));
    worker.once('error', (error) => finish({ error: error.message }));
    worker.once('exit', (code) => {
      if (!settled) finish({ error: `Structural worker exited with code ${code}.` });
    });
  });
}

async function readStructuralFiles(root: string, files: string[]): Promise<StructuralFile[]> {
  if (files.length > MAX_STRUCTURAL_FILES)
    throw new Error(`Structural check exceeds ${MAX_STRUCTURAL_FILES} changed source files.`);
  const absoluteRoot = path.resolve(root);
  const realRoot = await realpath(absoluteRoot);
  const sources: StructuralFile[] = [];
  let totalBytes = 0;
  for (const file of files) {
    const full = inside(absoluteRoot, file);
    if (!full) throw new Error('An in-scope source path escapes the repository.');
    const info = await lstat(full);
    if (!info.isFile() || info.isSymbolicLink())
      throw new Error('An in-scope source file is not a regular file.');
    if (info.size > MAX_STRUCTURAL_FILE_BYTES)
      throw new Error(`An in-scope source file exceeds ${MAX_STRUCTURAL_FILE_BYTES} bytes.`);
    const flags =
      fsConstants.O_RDONLY | (fsConstants.O_NOFOLLOW ?? 0) | (fsConstants.O_NONBLOCK ?? 0);
    const handle = await open(full, flags);
    let content: string;
    try {
      const openedInfo = await handle.stat();
      if (!openedInfo.isFile() || openedInfo.dev !== info.dev || openedInfo.ino !== info.ino)
        throw new Error('An in-scope source file changed while it was being opened.');
      const realTarget = await realpath(full);
      const relative = path.relative(realRoot, realTarget);
      if (relative.startsWith(`..${path.sep}`) || relative === '..' || path.isAbsolute(relative))
        throw new Error('An in-scope source file resolves outside the repository.');
      const buffer = await readBounded(handle, MAX_STRUCTURAL_FILE_BYTES);
      if (buffer.includes(0)) throw new Error('An in-scope source file is binary.');
      totalBytes += buffer.byteLength;
      if (totalBytes > MAX_STRUCTURAL_TOTAL_BYTES)
        throw new Error(`Structural input exceeds ${MAX_STRUCTURAL_TOTAL_BYTES} bytes.`);
      try {
        content = new TextDecoder('utf-8', { fatal: true }).decode(buffer);
      } catch {
        throw new Error('An in-scope source file is not valid UTF-8.');
      }
    } finally {
      await handle.close();
    }
    sources.push({ file, content });
  }
  return sources;
}

async function evaluateStructuralRule(
  root: string,
  rule: Rule,
  changes: Changes,
): Promise<Finding> {
  const check = rule.check;
  if (check.type !== 'forbidden-import' && check.type !== 'forbidden-call')
    return finding(rule, 'cannot-verify', 'Unsupported structural rule type.');
  const matchers = check.paths.map((pattern) => picomatch(pattern));
  const scoped = changes.files.filter((file) => matchers.some((matcher) => matcher(file)));
  if (!scoped.length)
    return finding(rule, 'not-applicable', 'No changed paths match this rule scope.');
  const files = scoped.filter((file) => !changes.deleted.has(file));
  if (!files.length)
    return finding(rule, 'not-applicable', 'No non-deleted changed paths match this rule scope.');
  const unreadable = changes.unreadable.filter(
    (file) => !changes.deleted.has(file) && matchers.some((matcher) => matcher(file)),
  );
  if (unreadable.length)
    return finding(
      rule,
      'cannot-verify',
      `Could not read ${unreadable.length} in-scope changed file(s).`,
      unreadable
        .slice(0, 20)
        .map((file) => ({ file, text: 'File could not be read as source text.' })),
    );
  const unsupported = files.filter((file) => !SOURCE_EXTENSION.test(file));
  if (unsupported.length)
    return finding(
      rule,
      'cannot-verify',
      `${unsupported.length} in-scope file(s) do not use a supported JavaScript or TypeScript extension.`,
      unsupported.slice(0, 20).map((file) => ({ file, text: 'Unsupported source file type.' })),
    );
  const sources = await readStructuralFiles(root, files);
  const targets = check.type === 'forbidden-import' ? check.modules : check.callees;
  const result = await evaluateStructural(check.type, sources, targets);
  if ('error' in result) return finding(rule, 'cannot-verify', result.error);
  if (result.invalid.length)
    return finding(
      rule,
      'cannot-verify',
      `Could not parse ${result.invalid.length} in-scope source file(s).`,
      result.invalid.slice(0, 20),
    );
  if (result.matches)
    return finding(
      rule,
      'fail',
      `Found ${result.matches} forbidden ${check.type === 'forbidden-import' ? 'import' : 'call'} occurrence(s).`,
      result.evidence,
    );
  return finding(
    rule,
    'pass',
    `Checked ${sources.length} changed source file(s); no forbidden ${check.type === 'forbidden-import' ? 'import' : 'call'} was found.`,
    sources
      .slice(0, 3)
      .map((source) => ({ file: source.file, text: 'Source parsed successfully.' })),
  );
}

export async function evaluateRule(root: string, rule: Rule, changes: Changes): Promise<Finding> {
  const check = rule.check;
  try {
    switch (check.type) {
      case 'required-path': {
        const present = await exists(root, check.path);
        if (present === null)
          return finding(
            rule,
            'cannot-verify',
            'Path escapes the repository or could not be inspected.',
          );
        return present
          ? finding(rule, 'pass', 'Required path exists.', [
              { file: check.path, text: 'Path exists.' },
            ])
          : finding(rule, 'fail', 'Required path is missing.', [
              { file: check.path, text: 'Expected this path to exist.' },
            ]);
      }
      case 'forbidden-path': {
        const present = await exists(root, check.path);
        if (present === null)
          return finding(
            rule,
            'cannot-verify',
            'Path escapes the repository or could not be inspected.',
          );
        return present
          ? finding(rule, 'fail', 'Forbidden path exists.', [
              { file: check.path, text: 'Path exists.' },
            ])
          : finding(rule, 'pass', 'Forbidden path is absent.', [
              { file: check.path, text: 'Path does not exist.' },
            ]);
      }
      case 'glob': {
        const matcher = picomatch(check.pattern);
        const matches = changes.files.filter((file) => matcher(file));
        if (check.mode === 'require')
          return matches.length
            ? finding(
                rule,
                'pass',
                `Found ${matches.length} path matching the required pattern.`,
                matches.slice(0, 20).map((file) => ({ file, text: 'Matches required pattern.' })),
              )
            : finding(rule, 'fail', 'No path matches the required pattern.', [
                { file: check.pattern, text: 'Required pattern had no match.' },
              ]);
        return matches.length
          ? finding(
              rule,
              'fail',
              `Found ${matches.length} forbidden path match(es).`,
              matches.slice(0, 20).map((file) => ({ file, text: 'Matches forbidden pattern.' })),
            )
          : finding(rule, 'pass', 'No path matches the forbidden pattern.');
      }
      case 'diff-regex': {
        const matchers = check.paths.map((pattern) => picomatch(pattern));
        const relevant = changes.additions.filter((item) =>
          matchers.some((matcher) => matcher(item.file)),
        );
        const unscanned = changes.unreadable.filter((file) =>
          matchers.some((matcher) => matcher(file)),
        );
        if (unscanned.length)
          return finding(
            rule,
            'cannot-verify',
            `Could not read ${unscanned.length} in-scope changed file(s).`,
            unscanned
              .slice(0, 20)
              .map((file) => ({ file, text: 'File is binary, too large, or could not be read.' })),
          );
        if (relevant.length === 0)
          return finding(rule, 'not-applicable', 'No added lines match this rule scope.');
        if (relevant.length > MAX_REGEX_LINES)
          return finding(
            rule,
            'cannot-verify',
            `Regex input exceeds ${MAX_REGEX_LINES} changed lines.`,
          );
        if (relevant.some((item) => item.text.length > MAX_REGEX_LINE_LENGTH))
          return finding(
            rule,
            'cannot-verify',
            `Regex input contains a line longer than ${MAX_REGEX_LINE_LENGTH} characters.`,
          );
        const inputBytes = relevant.reduce(
          (size, item) => size + Buffer.byteLength(item.text, 'utf8'),
          0,
        );
        if (inputBytes > MAX_REGEX_INPUT_BYTES)
          return finding(rule, 'cannot-verify', 'Regex input exceeds the 8 MiB safety limit.');
        const result = await evaluateRegex(
          check.pattern,
          check.flags,
          relevant.map((item) => item.text),
        );
        if (result.timedOut)
          return finding(
            rule,
            'cannot-verify',
            `Regex evaluation exceeded ${REGEX_TIMEOUT_MS} ms.`,
          );
        if (result.error)
          return finding(rule, 'cannot-verify', `Regex could not run: ${result.error}`);
        const matches = (result.matches ?? [])
          .map((index) => relevant[index])
          .filter((item) => item !== undefined);
        return matches.length
          ? finding(
              rule,
              'fail',
              `Matched ${matches.length} added line(s).`,
              matches.slice(0, 20).map((item) => ({
                file: item.file,
                line: item.line,
                text: item.text.slice(0, 500),
              })),
            )
          : finding(
              rule,
              'pass',
              `Checked ${relevant.length} added line(s); no match.`,
              relevant
                .slice(0, 3)
                .map((item) => ({ file: item.file, line: item.line, text: 'Added line checked.' })),
            );
      }
      case 'source-requires-test': {
        const sourceMatch = picomatch(check.source);
        const testMatch = picomatch(check.tests);
        const sources = changes.files.filter((file) => sourceMatch(file));
        if (!sources.length)
          return finding(rule, 'not-applicable', 'No changed source files match this rule.');
        const tests = changes.files.filter((file) => testMatch(file));
        return tests.length
          ? finding(
              rule,
              'pass',
              'Changed source files are accompanied by changed test files.',
              tests.slice(0, 20).map((file) => ({ file, text: 'Changed test file.' })),
            )
          : finding(
              rule,
              'fail',
              'Source files changed without a matching test file change.',
              sources.slice(0, 20).map((file) => ({ file, text: 'Changed source file.' })),
            );
      }
      case 'dependency-allowlist':
      case 'dependency-denylist': {
        const full = inside(root, check.manifest);
        if (!full) return finding(rule, 'cannot-verify', 'Manifest path escapes the repository.');
        let manifest: unknown;
        try {
          const [realRoot, realTarget] = await Promise.all([realpath(root), realpath(full)]);
          const relative = path.relative(realRoot, realTarget);
          if (
            relative.startsWith(`..${path.sep}`) ||
            relative === '..' ||
            path.isAbsolute(relative)
          )
            return finding(rule, 'cannot-verify', 'Manifest resolves outside the repository.');
          const info = await lstat(full);
          if (!info.isFile())
            return finding(rule, 'cannot-verify', 'Dependency manifest is not a regular file.');
          if (info.size > 5 * 1024 * 1024)
            return finding(
              rule,
              'cannot-verify',
              'Dependency manifest exceeds the 5 MiB safety limit.',
            );
          manifest = JSON.parse(await readFile(full, 'utf8'));
        } catch {
          return finding(rule, 'cannot-verify', 'Dependency manifest is missing or invalid JSON.', [
            { file: check.manifest, text: 'Could not parse manifest.' },
          ]);
        }
        if (!manifest || typeof manifest !== 'object' || Array.isArray(manifest))
          return finding(rule, 'cannot-verify', 'Dependency manifest must contain a JSON object.');
        const record = manifest as Record<string, unknown>;
        const deps = Object.assign(
          {},
          typeof record.dependencies === 'object' && record.dependencies ? record.dependencies : {},
          typeof record.devDependencies === 'object' && record.devDependencies
            ? record.devDependencies
            : {},
        ) as Record<string, unknown>;
        const names = Object.keys(deps).sort();
        if (check.type === 'dependency-allowlist') {
          const denied = names.filter((name) => !check.allowed.includes(name));
          return denied.length
            ? finding(
                rule,
                'fail',
                `${denied.length} dependency name(s) are outside the allowlist.`,
                denied.map((name) => ({ file: check.manifest, text: name })),
              )
            : finding(rule, 'pass', 'All dependency names are allowlisted.', [
                { file: check.manifest, text: `${names.length} dependency name(s) checked.` },
              ]);
        }
        const denied = names.filter((name) => check.denied.includes(name));
        return denied.length
          ? finding(
              rule,
              'fail',
              `${denied.length} denied dependency name(s) found.`,
              denied.map((name) => ({ file: check.manifest, text: name })),
            )
          : finding(rule, 'pass', 'No denied dependency names found.', [
              { file: check.manifest, text: `${names.length} dependency name(s) checked.` },
            ]);
      }
      case 'naming-pattern': {
        const matchers = check.paths.map((pattern) => picomatch(pattern));
        const relevant = changes.files.filter((file) => matchers.some((matcher) => matcher(file)));
        if (!relevant.length)
          return finding(rule, 'not-applicable', 'No changed paths match this rule scope.');
        if (relevant.length > MAX_REGEX_LINES)
          return finding(
            rule,
            'cannot-verify',
            `Naming check exceeds ${MAX_REGEX_LINES} changed paths.`,
          );
        const names = relevant.map((file) => path.posix.basename(file));
        const result = await evaluateRegex(check.pattern, '', names);
        if (result.timedOut)
          return finding(
            rule,
            'cannot-verify',
            `Naming expression exceeded ${REGEX_TIMEOUT_MS} ms.`,
          );
        if (result.error)
          return finding(rule, 'cannot-verify', `Naming expression could not run: ${result.error}`);
        const valid = new Set(result.matches ?? []);
        const invalid = relevant.filter((_, index) => !valid.has(index));
        return invalid.length
          ? finding(
              rule,
              'fail',
              `${invalid.length} changed filename(s) do not match the naming pattern.`,
              invalid.map((file) => ({
                file,
                text: `Expected basename to match ${check.pattern}`,
              })),
            )
          : finding(
              rule,
              'pass',
              `${relevant.length} changed filename(s) match the naming pattern.`,
              relevant.map((file) => ({ file, text: 'Filename matches.' })),
            );
      }
      case 'forbidden-import':
      case 'forbidden-call':
        return await evaluateStructuralRule(root, rule, changes);
    }
  } catch (error) {
    return finding(rule, 'cannot-verify', `Check could not complete: ${(error as Error).message}`);
  }
}
