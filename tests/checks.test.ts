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
    const notChangedMultiple = await evaluateRule(
      repo,
      rule({ type: 'glob', pattern: 'src/**', mode: 'forbid' }),
      changeSet({ files: ['README.md', 'docs/guide.md'] }),
    );
    expect(notChangedMultiple.state).toBe('pass');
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

  it('passes when all changed filenames match the naming pattern', async () => {
    const repo = await setup();
    const finding = await evaluateRule(
      repo,
      rule({ type: 'naming-pattern', paths: ['src/**'], pattern: '^[a-z][a-z0-9-]*\\.ts$' }),
      changeSet({ files: ['src/good-file.ts', 'src/another2.ts'] }),
    );
    expect(finding.state).toBe('pass');
    expect(finding.evidence).toHaveLength(2);
  });

  it('finds forbidden static, re-exported, dynamic, and CommonJS imports with line evidence', async () => {
    const repo = await setup();
    await mkdir(path.join(repo, 'src'));
    await writeFile(
      path.join(repo, 'src', 'imports.ts'),
      [
        "import client from 'blocked-client';",
        "export { client } from 'blocked-reexport';",
        "const dynamic = import('blocked-dynamic');",
        "const commonjs = require('blocked-commonjs');",
        "import legacy = require('blocked-legacy');",
        "// import safe from 'blocked-client'",
        '',
      ].join('\n'),
    );
    const finding = await evaluateRule(
      repo,
      rule({
        type: 'forbidden-import',
        paths: ['src/**/*.ts'],
        modules: [
          'blocked-client',
          'blocked-reexport',
          'blocked-dynamic',
          'blocked-commonjs',
          'blocked-legacy',
        ],
      }),
      changeSet({ files: ['src/imports.ts'] }),
    );
    expect(finding.state).toBe('fail');
    expect(finding.evidence.map((item) => item.line)).toEqual([1, 2, 3, 4, 5]);
    expect(finding.evidence[0]?.text).toContain("'blocked-client'");
  });

  it('finds exact forbidden call expressions but ignores text and unrelated calls', async () => {
    const repo = await setup();
    await mkdir(path.join(repo, 'src'));
    await writeFile(
      path.join(repo, 'src', 'calls.js'),
      [
        "// eval('comment')",
        'const text = "process.exit(0)";',
        "eval('unsafe');",
        'process.exit(1);',
        'other.exit(2);',
        '',
      ].join('\n'),
    );
    const finding = await evaluateRule(
      repo,
      rule({ type: 'forbidden-call', paths: ['src/**/*.js'], callees: ['eval', 'process.exit'] }),
      changeSet({ files: ['src/calls.js'] }),
    );
    expect(finding.state).toBe('fail');
    expect(finding.evidence.map((item) => item.line)).toEqual([3, 4]);
  });

  it('passes clean structural input and returns not-applicable outside its scope', async () => {
    const repo = await setup();
    await mkdir(path.join(repo, 'src'));
    await writeFile(path.join(repo, 'src', 'safe.ts'), "import safe from 'allowed-module';\n");
    const clean = await evaluateRule(
      repo,
      rule({ type: 'forbidden-import', paths: ['src/**/*.ts'], modules: ['blocked-module'] }),
      changeSet({ files: ['src/safe.ts'] }),
    );
    const outOfScope = await evaluateRule(
      repo,
      rule({ type: 'forbidden-import', paths: ['src/**/*.ts'], modules: ['blocked-module'] }),
      changeSet({ files: ['README.md'] }),
    );
    expect(clean.state).toBe('pass');
    expect(outOfScope.state).toBe('not-applicable');
  });

  it('returns cannot-verify for parser errors, unsupported files, and unreadable scoped files', async () => {
    const repo = await setup();
    await mkdir(path.join(repo, 'src'));
    await writeFile(path.join(repo, 'src', 'broken.ts'), 'function {\n');
    const check = rule({
      type: 'forbidden-call',
      paths: ['src/**'],
      callees: ['eval'],
    });
    const parseError = await evaluateRule(repo, check, changeSet({ files: ['src/broken.ts'] }));
    const unsupported = await evaluateRule(repo, check, changeSet({ files: ['src/template.vue'] }));
    const unreadable = await evaluateRule(
      repo,
      check,
      changeSet({ files: ['src/binary.ts'], unreadable: ['src/binary.ts'] }),
    );
    expect(parseError.state).toBe('cannot-verify');
    expect(unsupported.state).toBe('cannot-verify');
    expect(unreadable.state).toBe('cannot-verify');
  });

  it('refuses structural checks on symlinks, oversized files, and excessive file counts', async () => {
    const repo = await setup();
    const external = await mkdtemp(path.join(os.tmpdir(), 'receipt-structural-external-'));
    directories.push(external);
    await mkdir(path.join(repo, 'src'));
    await writeFile(path.join(external, 'escape.ts'), 'process.exit(1);\n');
    await symlink(path.join(external, 'escape.ts'), path.join(repo, 'src', 'escape.ts'));
    await writeFile(path.join(repo, 'src', 'large.ts'), ' '.repeat(2 * 1024 * 1024 + 1));
    const check = rule({
      type: 'forbidden-call',
      paths: ['src/**/*.ts'],
      callees: ['process.exit'],
    });
    const symlinkResult = await evaluateRule(repo, check, changeSet({ files: ['src/escape.ts'] }));
    const oversized = await evaluateRule(repo, check, changeSet({ files: ['src/large.ts'] }));
    const tooMany = await evaluateRule(
      repo,
      check,
      changeSet({ files: Array.from({ length: 501 }, (_, index) => `src/${index}.ts`) }),
    );
    expect(symlinkResult.state).toBe('cannot-verify');
    expect(oversized.state).toBe('cannot-verify');
    expect(tooMany.state).toBe('cannot-verify');
  });
});
