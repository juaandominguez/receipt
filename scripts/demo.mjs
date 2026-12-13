import { spawnSync } from 'node:child_process';
import { appendFile, cp, mkdir, mkdtemp } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import process from 'node:process';
import { join } from 'node:path';
import { fileURLToPath, URL } from 'node:url';

const workspaceRoot = fileURLToPath(new URL('../', import.meta.url));
const demoDirectory = await mkdtemp(join(tmpdir(), 'receipt-demo-'));
const cliPath = join(workspaceRoot, 'packages/cli/dist/cli.js');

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

function receipt(...args) {
  run(process.execPath, [cliPath, ...args, '--root', demoDirectory]);
}

await mkdir(join(demoDirectory, 'src'), { recursive: true });
await mkdir(join(demoDirectory, 'tests'), { recursive: true });
await cp(join(workspaceRoot, 'examples/minimal/AGENTS.md'), join(demoDirectory, 'AGENTS.md'));
await cp(
  join(workspaceRoot, 'examples/minimal/src/greeter.ts'),
  join(demoDirectory, 'src/greeter.ts'),
);
await cp(
  join(workspaceRoot, 'examples/minimal/tests/greeter.test.ts'),
  join(demoDirectory, 'tests/greeter.test.ts'),
);

process.stdout.write('\n1. Initialize Receipt in the temporary example repository.\n');
receipt('init');

process.stdout.write('\n2. Discover the repository guidance.\n');
receipt('discover');

process.stdout.write('\n3. Extract reviewable rule candidates.\n');
receipt('extract');

process.stdout.write(
  '\n4. Demo-only review step: apply the pre-reviewed example rules. In a real repository, a maintainer reviews candidates and edits rules.lock.yaml manually.\n',
);
await cp(
  join(workspaceRoot, 'examples/minimal/rules.lock.yaml'),
  join(demoDirectory, 'rules.lock.yaml'),
);
receipt('validate');

process.stdout.write(
  '\n5. Create a clean Git baseline, then introduce one deliberate violation.\n',
);
git('init', '--quiet');
git('config', 'user.name', 'Receipt Demo');
git('config', 'user.email', 'receipt-demo@example.invalid');
git('add', '.');
git('commit', '--quiet', '-m', 'Reviewed example rules');

await appendFile(
  join(demoDirectory, 'src/greeter.ts'),
  '\n// TODO: remove this deliberately introduced violation\n',
);

process.stdout.write('\n6. Check the change and write the receipt.\n');
receipt('check');
process.stdout.write(`\nDemo repository and receipts: ${demoDirectory}\n`);
