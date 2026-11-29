import { lstat, readFile, realpath } from 'node:fs/promises';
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
        const matches = changes.files.filter(matcher);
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
        const sources = changes.files.filter(sourceMatch);
        if (!sources.length)
          return finding(rule, 'not-applicable', 'No changed source files match this rule.');
        const tests = changes.files.filter(testMatch);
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
    }
  } catch (error) {
    return finding(rule, 'cannot-verify', `Check could not complete: ${(error as Error).message}`);
  }
}
