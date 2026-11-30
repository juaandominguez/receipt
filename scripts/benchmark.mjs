import { Console } from 'node:console';
import { mkdir, rename, writeFile, rm } from 'node:fs/promises';
import path from 'node:path';
import process from 'node:process';
import { randomUUID } from 'node:crypto';
import { runBenchmark } from './benchmark-lib.mjs';

const console = new Console(process.stdout, process.stderr);

const args = process.argv.slice(2);
let datasetPath;
let outputPath;
let checkSmoke = false;
for (let index = 0; index < args.length; index += 1) {
  const arg = args[index];
  if (arg === '--') continue;
  if (arg === '--dataset') datasetPath = args[++index];
  else if (arg === '--output') outputPath = args[++index];
  else if (arg === '--check-smoke') checkSmoke = true;
  else throw new Error('Unknown benchmark option: ' + arg);
}
if (!datasetPath)
  throw new Error(
    'Usage: pnpm benchmark -- --dataset <labeled-dataset.json> [--output <report.json>]',
  );
const report = await runBenchmark(datasetPath);
if (checkSmoke) {
  const observed = Object.fromEntries(report.cases.map((item) => [item.id, item.state]));
  const expected = {
    'regex-todo-violation': 'fail',
    'regex-clean-code': 'pass',
    'required-file-missing': 'fail',
    'required-file-present': 'pass',
    'test-missing': 'fail',
    'test-changed': 'pass',
    'required-glob-missing': 'fail',
    'required-glob-present': 'pass',
    'forbidden-file-present': 'fail',
    'forbidden-file-absent': 'pass',
    'dependency-not-allowed': 'fail',
    'structural-forbidden-import': 'fail',
    'structural-forbidden-call-clean': 'pass',
    'binary-abstention': 'cannot-verify',
  };
  if (
    report.dataset.provenance !== 'synthetic-smoke' ||
    report.dataset.caseCount !== Object.keys(expected).length ||
    report.releaseCriterion.met ||
    report.metrics.truePositive !== 7 ||
    report.metrics.falsePositive !== 0 ||
    report.metrics.trueNegative !== 6 ||
    report.metrics.falseNegative !== 0 ||
    report.metrics.labeledAmbiguous !== 1 ||
    Object.entries(expected).some(([id, state]) => observed[id] !== state)
  )
    throw new Error('Synthetic benchmark smoke cases did not match expected states.');
  console.log('Benchmark smoke passed; synthetic results do not satisfy the release criterion.');
} else {
  const output = JSON.stringify(report, null, 2) + '\n';
  if (!outputPath) process.stdout.write(output);
  else await atomicWrite(outputPath, output);
}

async function atomicWrite(file, contents) {
  const target = path.resolve(file);
  const temporary = target + '.' + process.pid + '.' + randomUUID() + '.tmp';
  await mkdir(path.dirname(target), { recursive: true });
  try {
    await writeFile(temporary, contents, { encoding: 'utf8', flag: 'wx', mode: 0o600 });
    await rename(temporary, target);
  } catch (error) {
    await rm(temporary, { force: true }).catch(() => undefined);
    throw error;
  }
}
