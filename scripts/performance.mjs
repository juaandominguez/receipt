import { execFileSync } from 'node:child_process';
import { Console } from 'node:console';
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import process from 'node:process';
import { performance } from 'node:perf_hooks';
import { fileURLToPath } from 'node:url';

const REPOSITORY_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const console = new Console(process.stdout, process.stderr);
const SAMPLE_COUNT = 15;
const WARMUP_COUNT = 2;
const FILE_COUNT = 500;
const RULES = [
  {
    id: 'security-policy',
    check: { type: 'required-path', path: 'SECURITY.md' },
  },
  {
    id: 'no-env-file',
    check: { type: 'forbidden-path', path: '.env' },
  },
  {
    id: 'source-path-required',
    check: { type: 'glob', pattern: 'src/**/*.ts', mode: 'require' },
  },
  {
    id: 'unsafe-call-regex',
    check: { type: 'diff-regex', pattern: 'UNSAFE_CALL', paths: ['src/**'] },
  },
  {
    id: 'tests-for-source',
    check: {
      type: 'source-requires-test',
      source: 'src/**/*.ts',
      tests: 'tests/**/*.test.ts',
    },
  },
  {
    id: 'dependency-allowlist',
    check: { type: 'dependency-allowlist', manifest: 'package.json', allowed: ['zod'] },
  },
  {
    id: 'dependency-denylist',
    check: { type: 'dependency-denylist', manifest: 'package.json', denied: ['left-pad'] },
  },
  {
    id: 'source-file-naming',
    check: {
      type: 'naming-pattern',
      paths: ['src/**/*.ts'],
      pattern: '^[a-z][a-z0-9-]*\\.ts$',
    },
  },
  {
    id: 'no-forbidden-import',
    check: {
      type: 'forbidden-import',
      paths: ['src/**/*.ts'],
      modules: ['node:child_process'],
    },
  },
  {
    id: 'no-forbidden-call',
    check: {
      type: 'forbidden-call',
      paths: ['src/**/*.ts'],
      callees: ['eval', 'process.exit'],
    },
  },
].map((rule) => ({
  ...rule,
  text: 'Follow the documented repository engineering standard.',
  source: { file: 'AGENTS.md', line: 1 },
  severity: 'error',
}));

function git(root, args) {
  execFileSync('git', args, { cwd: root, stdio: 'ignore' });
}

function percentile(values, fraction) {
  const sorted = [...values].sort((a, b) => a - b);
  return sorted[Math.ceil(sorted.length * fraction) - 1] ?? sorted[0] ?? 0;
}

function round(value) {
  return Number(value.toFixed(2));
}

async function createFixture(root) {
  await mkdir(path.join(root, 'src'), { recursive: true });
  await mkdir(path.join(root, 'tests'), { recursive: true });
  await writeFile(path.join(root, 'AGENTS.md'), 'Always follow approved rules.\n');
  await writeFile(path.join(root, 'SECURITY.md'), '# Security\n');
  await writeFile(path.join(root, 'package.json'), '{"dependencies":{"zod":"^4.0.0"}}\n');
  await writeFile(
    path.join(root, 'receipt.yaml'),
    'version: 1\ngate: warn\nignoredPaths:\n  - receipt.json\n  - receipt.sarif\n',
  );
  await writeFile(
    path.join(root, 'rules.lock.yaml'),
    `${JSON.stringify({ version: 1, rules: RULES }, null, 2)}\n`,
  );

  const sourceCount = FILE_COUNT / 2;
  for (let index = 0; index < sourceCount; index += 1) {
    const name = `module-${String(index).padStart(3, '0')}.ts`;
    await writeFile(path.join(root, 'src', name), `export const value${index} = ${index};\n`);
    await writeFile(
      path.join(root, 'tests', `${name.replace(/\.ts$/, '')}.test.ts`),
      `import { value${index} } from '../src/${name}';\nexport const testValue${index} = value${index};\n`,
    );
  }

  git(root, ['init', '--quiet']);
  git(root, ['config', 'user.name', 'Receipt Performance Fixture']);
  git(root, ['config', 'user.email', 'receipt-performance@example.invalid']);
  git(root, ['add', '.']);
  git(root, ['commit', '--quiet', '-m', 'Create 500-file baseline']);

  for (let index = 0; index < sourceCount; index += 1) {
    const name = `module-${String(index).padStart(3, '0')}.ts`;
    await writeFile(
      path.join(root, 'src', name),
      `export const value${index} = ${index};\nexport const updated${index} = true;\n`,
    );
    await writeFile(
      path.join(root, 'tests', `${name.replace(/\.ts$/, '')}.test.ts`),
      `import { value${index} } from '../src/${name}';\nexport const testValue${index} = value${index};\nexport const updatedTest${index} = true;\n`,
    );
  }
}

const temporaryRoot = await mkdtemp(path.join(os.tmpdir(), 'receipt-performance-'));
try {
  await createFixture(temporaryRoot);
  const cli = path.join(REPOSITORY_ROOT, 'packages/cli/dist/cli.js');
  const elapsed = [];
  for (let run = 0; run < WARMUP_COUNT + SAMPLE_COUNT; run += 1) {
    const started = performance.now();
    try {
      execFileSync(process.execPath, [cli, 'check', '--root', temporaryRoot], {
        cwd: REPOSITORY_ROOT,
        stdio: ['ignore', 'ignore', 'pipe'],
        maxBuffer: 1024 * 1024,
      });
    } catch (error) {
      process.stderr.write(error.stderr?.toString() ?? `${error}\n`);
      throw new Error('Receipt performance fixture did not produce a successful check.', {
        cause: error,
      });
    }
    const duration = performance.now() - started;
    if (run >= WARMUP_COUNT) elapsed.push(duration);
  }

  const receipt = JSON.parse(await readFile(path.join(temporaryRoot, 'receipt.json'), 'utf8'));
  if (
    receipt.findings?.length !== RULES.length ||
    receipt.findings.some((finding) => finding.state !== 'pass')
  )
    throw new Error('Performance fixture did not produce ten passing deterministic findings.');

  const p50Ms = round(percentile(elapsed, 0.5));
  const p95Ms = round(percentile(elapsed, 0.95));
  const result = {
    benchmark: 'receipt-cli-500-file-v1',
    node: process.versions.node,
    platform: process.platform,
    architecture: process.arch,
    changedFiles: FILE_COUNT,
    deterministicRules: RULES.length,
    samples: SAMPLE_COUNT,
    warmups: WARMUP_COUNT,
    runtimeMs: { p50: p50Ms, p95: p95Ms, max: round(Math.max(...elapsed)) },
    targetsMs: { typical: 10_000, p95For500Files: 60_000 },
    targetsMet: p50Ms < 10_000 && p95Ms < 60_000,
  };
  console.log(JSON.stringify(result, null, 2));
  if (!result.targetsMet) process.exitCode = 1;
} finally {
  await rm(temporaryRoot, { recursive: true, force: true });
}
