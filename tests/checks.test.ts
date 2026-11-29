import { mkdtemp, mkdir, symlink, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { evaluateRule } from '@receipt/core';
import { changeSet, removeDirectory, rule } from './helpers.js';

let root = '';
const directories: string[] = [];

async function setup(): Promise<string> {
  root = await mkdtemp(path.join(os.tmpdir(), 'receipt-check-'));
  directories.push(root);
  return root;
}

afterEach(async () => {
  await Promise.all(directories.splice(0).map(removeDirectory));
});

describe('deterministic checks', () => {
  it('distinguishes required and forbidden path results', async () => {
    const repo = await setup();
    await writeFile(path.join(repo, 'README.md'), 'ok');
    const required = await evaluateRule(
      repo,
      rule({ type: 'required-path', path: 'README.md' }),
      changeSet(),
    );
    const missing = await evaluateRule(
      repo,
      rule({ type: 'required-path', path: 'missing.md' }),
      changeSet(),
    );
    const forbidden = await evaluateRule(
      repo,
      rule({ type: 'forbidden-path', path: 'README.md' }),
      changeSet(),
    );
    expect(required.state).toBe('pass');
    expect(missing.state).toBe('fail');
    expect(forbidden.state).toBe('fail');
  });

  it('does not inspect a symlink that resolves outside the repository', async () => {
    const repo = await setup();
    const external = await mkdtemp(path.join(os.tmpdir(), 'receipt-external-'));
    directories.push(external);
    await writeFile(path.join(external, 'private.txt'), 'secret');
    await symlink(path.join(external, 'private.txt'), path.join(repo, 'escape.txt'));
    const finding = await evaluateRule(
      repo,
      rule({ type: 'required-path', path: 'escape.txt' }),
      changeSet(),
    );
    expect(finding.state).toBe('cannot-verify');
  });

  it('matches globs only against changed paths', async () => {
    const repo = await setup();
    await mkdir(path.join(repo, 'src'));
    await writeFile(path.join(repo, 'src', 'unchanged.ts'), 'existing');
    const notChanged = await evaluateRule(
      repo,
      rule({ type: 'glob', pattern: 'src/**', mode: 'forbid' }),
      changeSet({ files: ['README.md'] }),
    );
    const changed = await evaluateRule(
      repo,
      rule({ type: 'glob', pattern: 'src/**', mode: 'forbid' }),
      changeSet({ files: ['src/new.ts'] }),
    );
    expect(notChanged.state).toBe('pass');
    expect(changed.state).toBe('fail');
    const required = await evaluateRule(
      repo,
      rule({ type: 'glob', pattern: 'src/**', mode: 'require' }),
      changeSet({ files: ['src/new.ts'] }),
    );
    expect(required.state).toBe('pass');
  });

  it('reports regex matches with exact line evidence and treats empty scope as not applicable', async () => {
    const repo = await setup();
    const matching = await evaluateRule(
      repo,
      rule({ type: 'diff-regex', pattern: 'TODO', paths: ['src/**'] }),
      changeSet({ additions: [{ file: 'src/a.ts', line: 12, text: '// TODO remove' }] }),
    );
    const empty = await evaluateRule(
      repo,
      rule({ type: 'diff-regex', pattern: 'TODO', paths: ['src/**'] }),
      changeSet(),
    );
    expect(matching.state).toBe('fail');
    expect(matching.evidence[0]).toMatchObject({ file: 'src/a.ts', line: 12 });
    expect(empty.state).toBe('not-applicable');
  });

  it('does not pass a regex check when an in-scope changed file could not be read', async () => {
    const repo = await setup();
    const finding = await evaluateRule(
      repo,
      rule({ type: 'diff-regex', pattern: 'secret', paths: ['src/**'] }),
      changeSet({ unreadable: ['src/large.ts'] }),
    );
    expect(finding.state).toBe('cannot-verify');
  });

  it('requires a changed test when source changes', async () => {
    const repo = await setup();
    const sourceOnly = await evaluateRule(
      repo,
      rule({ type: 'source-requires-test', source: 'src/**/*.ts', tests: '**/*.test.ts' }),
      changeSet({ files: ['src/a.ts'] }),
    );
    const paired = await evaluateRule(
      repo,
      rule({ type: 'source-requires-test', source: 'src/**/*.ts', tests: '**/*.test.ts' }),
      changeSet({ files: ['src/a.ts', 'tests/a.test.ts'] }),
    );
    const unrelated = await evaluateRule(
      repo,
      rule({ type: 'source-requires-test', source: 'src/**/*.ts', tests: '**/*.test.ts' }),
      changeSet({ files: ['README.md'] }),
    );
    expect(sourceOnly.state).toBe('fail');
    expect(paired.state).toBe('pass');
    expect(unrelated.state).toBe('not-applicable');
  });

  it('checks dependency allow and deny lists and does not follow manifest symlinks', async () => {
    const repo = await setup();
    await writeFile(
      path.join(repo, 'package.json'),
      JSON.stringify({ dependencies: { safe: '1', blocked: '2' } }),
    );
    const allow = await evaluateRule(
      repo,
      rule({ type: 'dependency-allowlist', allowed: ['safe'] }),
      changeSet(),
    );
    const allowAll = await evaluateRule(
      repo,
      rule({ type: 'dependency-allowlist', allowed: ['safe', 'blocked'] }),
      changeSet(),
    );
    const deny = await evaluateRule(
      repo,
      rule({ type: 'dependency-denylist', denied: ['blocked'] }),
      changeSet(),
    );
    expect(allow.state).toBe('fail');
    expect(allowAll.state).toBe('pass');
    expect(deny.state).toBe('fail');

    const external = await mkdtemp(path.join(os.tmpdir(), 'receipt-manifest-'));
    directories.push(external);
    await writeFile(path.join(external, 'package.json'), '{"dependencies":{"secret":"1"}}');
    await writeFile(path.join(repo, 'outside.json'), '');
    const manifest = path.join(repo, 'package.json');
    await (await import('node:fs/promises')).unlink(manifest);
    await symlink(path.join(external, 'package.json'), manifest);
    const symlinkResult = await evaluateRule(
      repo,
      rule({ type: 'dependency-denylist', manifest: 'package.json', denied: ['secret'] }),
      changeSet(),
    );
    expect(symlinkResult.state).toBe('cannot-verify');
  });

  it('reports malformed patterns as cannot-verify', async () => {
    const repo = await setup();
    const finding = await evaluateRule(
      repo,
      rule({ type: 'diff-regex', pattern: '(', paths: ['**/*'] }),
      changeSet({ additions: [{ file: 'a.ts', line: 1, text: 'line' }] }),
    );
    expect(finding.state).toBe('cannot-verify');
  });

  it('bounds untrusted regex execution and returns cannot-verify on timeout', async () => {
    const repo = await setup();
    const finding = await evaluateRule(
      repo,
      rule({ type: 'diff-regex', pattern: '(a+)+$', paths: ['src/**'] }),
      changeSet({
        additions: [{ file: 'src/a.ts', line: 1, text: `${'a'.repeat(8_000)}!` }],
      }),
    );
    expect(finding.state).toBe('cannot-verify');
    expect(finding.message).toContain('exceeded');
  });

  it('applies naming patterns through the same bounded regex runner', async () => {
    const repo = await setup();
    const finding = await evaluateRule(
      repo,
      rule({ type: 'naming-pattern', paths: ['src/**'], pattern: '^[a-z]+\\.test\\.ts$' }),
      changeSet({ files: ['src/good.test.ts', 'src/BadFile.ts'] }),
    );
    expect(finding.state).toBe('fail');
    expect(finding.evidence.map((item) => item.file)).toEqual(['src/BadFile.ts']);
  });
});
