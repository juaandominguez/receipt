import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import path from 'node:path';
import { lstat, readFile } from 'node:fs/promises';

const exec = promisify(execFile);

export interface Changes {
  files: string[];
  additions: Array<{ file: string; line: number; text: string }>;
  unreadable: string[];
  deleted: Set<string>;
  commit: string | null;
}

const MAX_TEXT_FILE_BYTES = 2 * 1024 * 1024;
const MAX_TOTAL_UNTRACKED_BYTES = 50 * 1024 * 1024;

export async function readChanges(root: string, baseCommit?: string): Promise<Changes> {
  const git = async (...args: string[]): Promise<string> =>
    (
      await exec('git', args, {
        cwd: root,
        maxBuffer: 20 * 1024 * 1024,
        encoding: 'buffer',
        timeout: 30_000,
      })
    ).stdout.toString('utf8');
  await git('rev-parse', '--show-toplevel').catch(() => {
    throw new Error('Not inside a Git repository; cannot collect a trustworthy change set.');
  });
  if (baseCommit) {
    if (!/^[a-f\d]{40,64}$/i.test(baseCommit))
      throw new Error('Base must be a full Git commit SHA.');
    await git('cat-file', '-e', `${baseCommit}^{commit}`).catch(() => {
      throw new Error(`Base commit is not available in this repository: ${baseCommit}`);
    });
  }
  const commit = await git('rev-parse', 'HEAD')
    .catch(() => '')
    .then((s) => s.trim() || null);
  const status = await git('status', '--porcelain=v1', '-z', '--untracked-files=all');
  const trackedFiles = new Set((await git('ls-files', '-z')).split('\0').filter(Boolean));
  const files = new Set<string>();
  const deleted = new Set<string>();
  if (baseCommit) {
    const baseFiles = await git('diff', '--no-renames', '--name-only', '-z', baseCommit, '--');
    for (const file of baseFiles.split('\0')) if (file) files.add(file);
    const baseDeleted = await git(
      'diff',
      '--no-renames',
      '--diff-filter=D',
      '--name-only',
      '-z',
      baseCommit,
      '--',
    );
    for (const file of baseDeleted.split('\0')) if (file) deleted.add(file);
  }
  const statusEntries = status.split('\0');
  for (let index = 0; index < statusEntries.length; index += 1) {
    const entry = statusEntries[index];
    if (!entry) continue;
    const code = entry.slice(0, 2);
    const file = entry.slice(3);
    if (code.includes('R') || code.includes('C')) {
      index += 1;
    }
    const normalized = file.split(path.sep).join('/');
    if (code.includes('D')) deleted.add(normalized);
    else {
      deleted.delete(normalized);
      files.add(normalized);
    }
  }
  const additions: Changes['additions'] = [];
  const unreadable: string[] = [];
  const parseDiff = (diff: string, file: string): void => {
    let newLine = 0;
    for (const line of diff.split(/\r?\n/)) {
      if (line.startsWith('Binary files ') || line.startsWith('GIT binary patch'))
        unreadable.push(file);
      if (line.startsWith('@@')) {
        const match = line.match(/\+(\d+)(?:,(\d+))?/);
        if (match?.[1]) newLine = Number(match[1]);
        continue;
      }
      if (line.startsWith('+') && !line.startsWith('+++'))
        additions.push({ file, line: newLine++, text: line.slice(1) });
      else if (line.startsWith(' ')) newLine++;
    }
  };
  let totalUntrackedBytes = 0;
  for (const file of files) {
    if (deleted.has(file)) continue;
    const full = path.join(root, file);
    const info = await lstat(full).catch(() => null);
    if (!info || !info.isFile() || info.size > MAX_TEXT_FILE_BYTES) {
      unreadable.push(file);
      continue;
    }
    if (trackedFiles.has(file)) {
      const diffArgs = [
        '--no-ext-diff',
        '--no-textconv',
        '--no-renames',
        '--no-color',
        '--unified=0',
      ];
      if (baseCommit) parseDiff(await git('diff', ...diffArgs, baseCommit, '--', file), file);
      else if (commit) parseDiff(await git('diff', ...diffArgs, 'HEAD', '--', file), file);
      else {
        parseDiff(await git('diff', ...diffArgs, '--cached', '--', file), file);
        parseDiff(await git('diff', ...diffArgs, '--', file), file);
      }
      continue;
    }
    if (totalUntrackedBytes + info.size > MAX_TOTAL_UNTRACKED_BYTES) {
      unreadable.push(file);
      continue;
    }
    totalUntrackedBytes += info.size;
    const buffer = await readFile(full).catch(() => null);
    if (buffer?.includes(0)) {
      unreadable.push(file);
      continue;
    }
    let content: string;
    try {
      if (!buffer) throw new Error('File could not be read');
      content = new TextDecoder('utf-8', { fatal: true }).decode(buffer);
    } catch {
      unreadable.push(file);
      continue;
    }
    if (content !== null) {
      content
        .split(/\r?\n/)
        .forEach((text, index) => additions.push({ file, line: index + 1, text }));
    }
  }
  return {
    files: [...files].sort(),
    additions,
    unreadable: [...new Set(unreadable)].sort(),
    deleted,
    commit,
  };
}
