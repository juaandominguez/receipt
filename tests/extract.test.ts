import { mkdtemp, mkdir, symlink, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { discover, extractCandidates } from '@receipt/extract';
import { removeDirectory } from './helpers.js';

const directories: string[] = [];
afterEach(async () => Promise.all(directories.splice(0).map(removeDirectory)));

describe('instruction discovery and draft extraction', () => {
  it('finds supported files and skips generated directories and symlinks', async () => {
    const root = await mkdtemp(path.join(os.tmpdir(), 'receipt-discovery-'));
    directories.push(root);
    await mkdir(path.join(root, '.cursor', 'rules'), { recursive: true });
    await mkdir(path.join(root, 'node_modules', 'ignored'), { recursive: true });
    await writeFile(path.join(root, 'AGENTS.md'), 'Always add tests for source changes.');
    await writeFile(path.join(root, '.cursor', 'rules', 'typescript.mdc'), 'Never use any.');
    await writeFile(path.join(root, 'node_modules', 'ignored', 'AGENTS.md'), 'ignore');
    const linked = await mkdtemp(path.join(os.tmpdir(), 'receipt-linked-'));
    directories.push(linked);
    await writeFile(path.join(linked, 'CLAUDE.md'), 'outside');
    await symlink(linked, path.join(root, 'linked'));

    expect(await discover(root)).toEqual(['.cursor/rules/typescript.mdc', 'AGENTS.md']);
    const candidates = await extractCandidates(root, await discover(root));
    expect(candidates).toHaveLength(2);
    expect(candidates[0]).toMatchObject({
      source: { file: '.cursor/rules/typescript.mdc', line: 1 },
      suggestedCheckType: null,
      review: 'pending',
    });
    expect(candidates[1]?.suggestedCheckType).toBe('source-requires-test');

    await mkdir(path.join(root, 'policies'));
    await writeFile(
      path.join(root, 'policies', 'coding.rules'),
      'Never put secrets in source code.',
    );
    expect(await discover(root, ['policies/*.rules'])).toEqual(['policies/coding.rules']);
    await writeFile(path.join(root, 'policies', 'ignored.rules'), 'Never use unsafe APIs.');
    expect(await discover(root, ['policies/*.rules'], ['policies/ignored.rules'])).toEqual([
      'policies/coding.rules',
    ]);
    expect(await discover(root, undefined, ['policies/**'])).toEqual([
      '.cursor/rules/typescript.mdc',
      'AGENTS.md',
    ]);
    await expect(extractCandidates(root, ['../outside.md'])).rejects.toThrow(
      'escapes the repository',
    );
  });

  it('joins wrapped Markdown instructions into complete, accurately located candidates', async () => {
    const root = await mkdtemp(path.join(os.tmpdir(), 'receipt-markdown-extract-'));
    directories.push(root);
    await writeFile(
      path.join(root, 'AGENTS.md'),
      [
        '# Development rules',
        '',
        '* **Always use `npm run dev` while iterating on the',
        '  application.** This keeps hot reload working.',
        '* **Do not run `npm run build` in the agent session.** If a production build is required,',
        '  perform it outside the interactive workflow.',
        '',
        '```md',
        'Always commit generated files.',
        '```',
      ].join('\n'),
    );
    const candidates = await extractCandidates(root, ['AGENTS.md']);
    expect(candidates).toHaveLength(3);
    expect(candidates).toMatchObject([
      {
        text: 'Always use npm run dev while iterating on the application.',
        source: { file: 'AGENTS.md', line: 3 },
        suggestedCheckType: null,
        review: 'pending',
      },
      {
        text: 'Do not run npm run build in the agent session.',
        source: { file: 'AGENTS.md', line: 5 },
        suggestedCheckType: null,
        review: 'pending',
      },
      {
        text: 'If a production build is required, perform it outside the interactive workflow.',
        source: { file: 'AGENTS.md', line: 5 },
        suggestedCheckType: null,
        review: 'pending',
      },
    ]);
  });

  it('suggests supported checks conservatively without approving candidates', async () => {
    const root = await mkdtemp(path.join(os.tmpdir(), 'receipt-check-suggestions-'));
    directories.push(root);
    const rules = [
      ['Changes to source files must include a matching test.', 'source-requires-test'],
      ['Never add .env files.', 'forbidden-path'],
      ['Always include the SECURITY.md file.', 'required-path'],
      ['Always use only approved dependencies.', 'dependency-allowlist'],
      ['Never use deprecated dependencies.', 'dependency-denylist'],
      ['File names must follow the naming pattern.', 'naming-pattern'],
      ['Use the documented file glob to constrain this check.', 'glob'],
      ['Use a regular expression to identify forbidden calls.', 'diff-regex'],
      ['Always use descriptive names.', null],
    ] as const;
    await writeFile(path.join(root, 'AGENTS.md'), rules.map(([text]) => text).join('\n\n'));

    const candidates = await extractCandidates(root, ['AGENTS.md']);
    expect(candidates.map((candidate) => candidate.suggestedCheckType)).toEqual(
      rules.map(([, suggestedCheckType]) => suggestedCheckType),
    );
    expect(candidates.every((candidate) => candidate.review === 'pending')).toBe(true);
  });
});
