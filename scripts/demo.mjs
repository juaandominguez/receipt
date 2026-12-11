#!/usr/bin/env node
import { spawnSync } from 'node:child_process';
import { appendFile, cp, mkdtemp } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import process from 'node:process';
import { join } from 'node:path';
import { fileURLToPath, URL } from 'node:url';

const workspaceRoot = fileURLToPath(new URL('../', import.meta.url));
const demoDirectory = await mkdtemp(join(tmpdir(), 'receipt-demo-'));

function run(command, args, options = {}) {
  const result = spawnSync(command, args, { stdio: 'inherit', ...options });
  if (result.error) throw result.error;
  if (result.status !== 0) {
    throw new Error(`${command} exited with status ${result.status ?? 'unknown'}`);
  }
}

function git(...args) {
  run('git', args, { cwd: demoDirectory, stdio: 'ignore' });
}

await cp(join(workspaceRoot, 'examples/minimal'), demoDirectory, { recursive: true });
git('init', '--quiet');
git('config', 'user.name', 'Receipt Demo');
git('config', 'user.email', 'receipt-demo@example.invalid');
git('add', '.');
git('commit', '--quiet', '-m', 'Clean baseline');

await appendFile(
  join(demoDirectory, 'src/greeter.ts'),
  '\n// TODO: remove this deliberately introduced violation\n',
);

run(process.execPath, [
  join(workspaceRoot, 'packages/cli/dist/cli.js'),
  'check',
  '--root',
  demoDirectory,
]);
process.stdout.write(`\nDemo repository and receipts: ${demoDirectory}\n`);
