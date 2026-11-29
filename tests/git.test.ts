import { execFileSync } from 'node:child_process';
import { mkdir, mkdtemp, rename, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { readChanges } from '@receipt/core';
import { removeDirectory } from './helpers.js';

const directories: string[] = [];
afterEach(async () => Promise.all(directories.splice(0).map(removeDirectory)));

async function gitRepo(): Promise<string> {
  const root = await mkdtemp(path.join(os.tmpdir(), 'receipt-git-'));
  directories.push(root);
  execFileSync('git', ['init', '--quiet'], { cwd: root });
  execFileSync('git', ['config', 'user.name', 'Receipt Tests'], { cwd: root });
  execFileSync('git', ['config', 'user.email', 'receipt-tests@example.invalid'], { cwd: root });
  await mkdir(path.join(root, 'src'));
  await writeFile(path.join(root, 'src', 'main.ts'), 'export const value = 1;\n');
  await writeFile(path.join(root, 'gone.txt'), 'remove me\n');
  await writeFile(path.join(root, 'old name.txt'), 'rename me\n');
  execFileSync('git', ['add', '.'], { cwd: root });
  execFileSync('git', ['commit', '--quiet', '-m', 'baseline'], { cwd: root });
  return root;
}

describe('Git change collection', () => {
  it('collects staged, unstaged, untracked, deleted, renamed, and unusual filenames', async () => {
    const root = await gitRepo();
    await writeFile(
      path.join(root, 'src', 'main.ts'),
      'export const value = 2;\nexport const staged = true;\n',
    );
    execFileSync('git', ['add', 'src/main.ts'], { cwd: root });
    await writeFile(
      path.join(root, 'src', 'main.ts'),
      'export const value = 2;\nexport const staged = true;\nexport const unstaged = true;\n',
    );
    await rm(path.join(root, 'gone.txt'));
    await rename(path.join(root, 'old name.txt'), path.join(root, 'renamed file ü.txt'));
    execFileSync('git', ['add', '-A'], { cwd: root });
    await writeFile(path.join(root, 'new file ü.ts'), 'export const untracked = true;\n');
    await writeFile(path.join(root, 'line\nbreak.ts'), 'export const newlineName = true;\n');

    const changes = await readChanges(root);
    expect(changes.files).toEqual(
      expect.arrayContaining([
        'line\nbreak.ts',
        'new file ü.ts',
        'renamed file ü.txt',
        'src/main.ts',
      ]),
    );
    expect(changes.deleted).toContain('gone.txt');
    expect(changes.additions).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ file: 'src/main.ts', text: 'export const staged = true;' }),
        expect.objectContaining({ file: 'src/main.ts', text: 'export const unstaged = true;' }),
        expect.objectContaining({ file: 'new file ü.ts', text: 'export const untracked = true;' }),
      ]),
    );
  });

  it('collects staged changes before the repository has its first commit', async () => {
    const root = await mkdtemp(path.join(os.tmpdir(), 'receipt-unborn-'));
    directories.push(root);
    execFileSync('git', ['init', '--quiet'], { cwd: root });
    await writeFile(path.join(root, 'staged.ts'), 'export const staged = true;\n');
    execFileSync('git', ['add', 'staged.ts'], { cwd: root });
    const changes = await readChanges(root);
    expect(changes.commit).toBeNull();
    expect(changes.additions).toEqual([
      expect.objectContaining({ file: 'staged.ts', text: 'export const staged = true;' }),
    ]);
  });

  it('collects committed changes from a supplied base SHA for pull request workspaces', async () => {
    const root = await gitRepo();
    const base = execFileSync('git', ['rev-parse', 'HEAD'], { cwd: root, encoding: 'utf8' }).trim();
    await writeFile(path.join(root, 'src', 'main.ts'), 'export const value = 2;\n// TODO added\n');
    await writeFile(path.join(root, 'new.ts'), 'export const added = true;\n');
    await rm(path.join(root, 'gone.txt'));
    execFileSync('git', ['add', '-A'], { cwd: root });
    execFileSync('git', ['commit', '--quiet', '-m', 'pull request changes'], { cwd: root });

    const changes = await readChanges(root, base);
    expect(changes.files).toEqual(expect.arrayContaining(['new.ts', 'src/main.ts']));
    expect(changes.deleted).toContain('gone.txt');
    expect(changes.additions).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ file: 'src/main.ts', text: '// TODO added' }),
        expect.objectContaining({ file: 'new.ts', text: 'export const added = true;' }),
      ]),
    );
    await expect(readChanges(root, 'HEAD')).rejects.toThrow('full Git commit SHA');
  });

  it('fails clearly outside a Git worktree rather than reporting an empty pass', async () => {
    const root = await mkdtemp(path.join(os.tmpdir(), 'receipt-not-git-'));
    directories.push(root);
    await expect(readChanges(root)).rejects.toThrow('Not inside a Git repository');
  });

  it('marks binary and oversized changed files unreadable instead of treating them as empty', async () => {
    const root = await gitRepo();
    await writeFile(path.join(root, 'binary.bin'), Buffer.from([0, 1, 2, 3]));
    await writeFile(path.join(root, 'large.ts'), Buffer.alloc(2 * 1024 * 1024 + 1, 0x61));
    const changes = await readChanges(root);
    expect(changes.unreadable).toEqual(expect.arrayContaining(['binary.bin', 'large.ts']));
  });
});
