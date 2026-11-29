import { createHash } from 'node:crypto';
import { lstat, readFile, readdir, realpath } from 'node:fs/promises';
import path from 'node:path';
import picomatch from 'picomatch';
import type { SuggestedCheckType } from '@receipt/schema';

const skipped = new Set(['.git', 'node_modules', 'dist', 'build', 'coverage', '.next', 'vendor']);
const namedFiles = new Set([
  'AGENTS.md',
  'CLAUDE.md',
  'GEMINI.md',
  'copilot-instructions.md',
  'SKILL.md',
]);
const MAX_VISITED_ENTRIES = 100_000;
const MAX_INSTRUCTION_FILES = 10_000;
const MAX_INSTRUCTION_FILE_BYTES = 1024 * 1024;
const MAX_TOTAL_INSTRUCTION_BYTES = 25 * 1024 * 1024;

export function isSupportedInstructionFile(relativePath: string): boolean {
  const name = path.posix.basename(relativePath);
  return (
    namedFiles.has(name) ||
    name === '.cursorrules' ||
    ((relativePath.startsWith('.cursor/rules/') || relativePath.includes('/.cursor/rules/')) &&
      name.endsWith('.mdc'))
  );
}

export interface RuleCandidate {
  id: string;
  text: string;
  source: { file: string; line: number };
  suggestedCheckType: SuggestedCheckType;
  review: 'pending';
}

interface MarkdownBlockPart {
  text: string;
  line: number;
  start: number;
}

interface MarkdownBlock {
  text: string;
  parts: MarkdownBlockPart[];
}

export async function discover(
  root: string,
  sourcePatterns?: string[],
  ignoredPatterns: string[] = [],
): Promise<string[]> {
  const absoluteRoot = path.resolve(root);
  const matchers = sourcePatterns?.map((pattern) => picomatch(pattern));
  const ignored = ignoredPatterns.map((pattern) => picomatch(pattern));
  const found: string[] = [];
  let visited = 0;

  async function walk(directory: string): Promise<void> {
    const entries = await readdir(directory, { withFileTypes: true });
    for (const entry of entries) {
      visited += 1;
      if (visited > MAX_VISITED_ENTRIES)
        throw new Error(
          `Instruction discovery exceeded the ${MAX_VISITED_ENTRIES}-entry safety limit.`,
        );
      if (entry.isSymbolicLink()) continue;

      const fullPath = path.join(directory, entry.name);
      const relativePath = path.relative(absoluteRoot, fullPath).split(path.sep).join('/');
      if (entry.isDirectory()) {
        const ignoredDirectory = ignored.some(
          (matcher) => matcher(relativePath) || matcher(`${relativePath}/__receipt_child__`),
        );
        if (!skipped.has(entry.name) && !ignoredDirectory) await walk(fullPath);
      } else if (entry.isFile()) {
        if (ignored.some((matcher) => matcher(relativePath))) continue;
        const isSupported = matchers
          ? matchers.some((matcher) => matcher(relativePath))
          : isSupportedInstructionFile(relativePath);
        if (isSupported) {
          found.push(relativePath);
          if (found.length > MAX_INSTRUCTION_FILES)
            throw new Error(
              `Found more than ${MAX_INSTRUCTION_FILES} instruction files; narrow instructionSources in receipt.yaml.`,
            );
        }
      }
    }
  }

  await walk(root);
  return found.sort();
}

export async function extractCandidates(root: string, files: string[]): Promise<RuleCandidate[]> {
  const absoluteRoot = path.resolve(root);
  const realRoot = await realpath(absoluteRoot);
  const drafts: RuleCandidate[] = [];
  let totalBytes = 0;

  for (const file of files) {
    const fullPath = path.resolve(absoluteRoot, file);
    const lexicalRelative = path.relative(absoluteRoot, fullPath);
    if (
      lexicalRelative.startsWith(`..${path.sep}`) ||
      lexicalRelative === '..' ||
      path.isAbsolute(lexicalRelative)
    )
      throw new Error(`Instruction source escapes the repository: ${file}`);

    const info = await lstat(fullPath);
    if (!info.isFile()) throw new Error(`Instruction source is not a regular file: ${file}`);
    if (info.size > MAX_INSTRUCTION_FILE_BYTES)
      throw new Error(`Instruction source exceeds the 1 MiB safety limit: ${file}`);
    totalBytes += info.size;
    if (totalBytes > MAX_TOTAL_INSTRUCTION_BYTES)
      throw new Error('Instruction sources exceed the 25 MiB total extraction limit.');

    const realPath = await realpath(fullPath);
    const realRelative = path.relative(realRoot, realPath);
    if (
      realRelative.startsWith(`..${path.sep}`) ||
      realRelative === '..' ||
      path.isAbsolute(realRelative)
    )
      throw new Error(`Instruction source resolves outside the repository: ${file}`);

    const buffer = await readFile(fullPath);
    let contents: string;
    try {
      contents = new TextDecoder('utf-8', { fatal: true }).decode(buffer);
    } catch (error) {
      throw new Error(`Instruction source is not valid UTF-8: ${file}`, { cause: error });
    }

    for (const block of markdownBlocks(contents)) {
      for (const statement of statements(block.text)) {
        const text = cleanMarkdown(statement.text);
        if (
          text.length < 12 ||
          text.length > 240 ||
          /^(?:#|`|\|)/.test(text) ||
          !/\b(?:must|should|never|always|required|avoid|do not|don't|use|keep|ensure)\b/i.test(
            text,
          )
        )
          continue;

        const line = lineAtOffset(block.parts, statement.offset);
        const hash = createHash('sha256')
          .update(`${file}\0${line}\0${text}`)
          .digest('hex')
          .slice(0, 12);
        drafts.push({
          id: `candidate-${line}-${hash}`,
          text,
          source: { file, line },
          suggestedCheckType: suggestCheckType(text),
          review: 'pending',
        });
      }
    }
  }

  return drafts;
}

function suggestCheckType(text: string): SuggestedCheckType {
  const normalized = text.toLowerCase();
  if (/\btests?\b/.test(normalized) && /\b(?:source|code|changes?)\b/.test(normalized))
    return 'source-requires-test';
  if (/\b(?:dependenc(?:y|ies)|packages?)\b/.test(normalized)) {
    if (/\b(?:only|allow|approved|permitted)\b/.test(normalized)) return 'dependency-allowlist';
    if (/\b(?:never|avoid|forbid|prohibit|do not|must not|deny)\b/.test(normalized))
      return 'dependency-denylist';
  }
  if (/\b(?:naming|name pattern|file names?)\b/.test(normalized)) return 'naming-pattern';
  if (
    /\b(?:never|avoid|forbid|prohibit|do not|must not)\b/.test(normalized) &&
    /\b(?:files?|paths?|directories|folders)\b/.test(normalized)
  )
    return 'forbidden-path';
  if (
    /\b(?:must|should|always|require|include)\b/.test(normalized) &&
    /\b(?:files?|paths?|directories|folders)\b/.test(normalized)
  )
    return 'required-path';
  if (/\b(?:regular expression|regex pattern)\b/.test(normalized)) return 'diff-regex';
  if (/\b(?:file glob|glob pattern|path pattern)\b/.test(normalized)) return 'glob';
  return null;
}

function markdownBlocks(contents: string): MarkdownBlock[] {
  const blocks: MarkdownBlock[] = [];
  let current: MarkdownBlockPart[] = [];
  let inFence = false;
  const flush = (): void => {
    if (current.length) {
      blocks.push({
        text: current.map((part) => part.text).join(' '),
        parts: current,
      });
      current = [];
    }
  };

  for (const [index, raw] of contents.split(/\r?\n/).entries()) {
    const trimmed = raw.trim();
    if (/^\s*(`{3,}|~{3,})/.test(raw)) {
      flush();
      inFence = !inFence;
      continue;
    }
    if (inFence) continue;
    if (
      !trimmed ||
      /^\s{0,3}#/.test(raw) ||
      /^\s*\|/.test(raw) ||
      /^\s*>/.test(raw) ||
      /^\s*(?:-{3,}|\*{3,}|_{3,})\s*$/.test(raw)
    ) {
      flush();
      continue;
    }

    const listItem = /^\s*(?:[-*+]\s+|\d+[.)]\s+)/.test(raw);
    if (listItem) flush();
    const text = raw.replace(/^\s*(?:[-*+]\s+|\d+[.)]\s+)/, '').trim();
    if (!text) continue;
    const start = current.length
      ? current[current.length - 1]!.start + current[current.length - 1]!.text.length + 1
      : 0;
    current.push({ text, line: index + 1, start });
  }
  flush();
  return blocks;
}

function statements(text: string): Array<{ text: string; offset: number }> {
  const segmenter = new Intl.Segmenter('en', { granularity: 'sentence' });
  return [...segmenter.segment(text)].map(({ segment, index }) => ({
    text: segment.trim(),
    offset: index,
  }));
}

function lineAtOffset(parts: MarkdownBlockPart[], offset: number): number {
  let line = parts[0]?.line ?? 1;
  for (const part of parts) {
    if (part.start > offset) break;
    line = part.line;
  }
  return line;
}

function cleanMarkdown(value: string): string {
  return (
    value
      .replace(/`([^`]+)`/g, '$1')
      // Sentence boundaries can split an emphasis span, so remove delimiters
      // independently instead of expecting each candidate to contain a pair.
      .replace(/\*\*|__|[*_`]/g, '')
      .replace(/\s+/g, ' ')
      .trim()
  );
}
