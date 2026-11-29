import { spawnSync } from 'node:child_process';
import { mkdtemp, readFile, stat, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterEach, describe, expect, it } from 'vitest';
import { validateDataset } from '../scripts/benchmark-lib.mjs';
import { removeDirectory } from './helpers.js';

const directories: string[] = [];
const cliPath = fileURLToPath(new URL('../scripts/benchmark-review.mjs', import.meta.url));
afterEach(async () => Promise.all(directories.splice(0).map(removeDirectory)));

describe('benchmark review CLI', () => {
  it('writes private reviewer packets and merges completed independent labels', async () => {
    const directory = await mkdtemp(path.join(os.tmpdir(), 'receipt-review-cli-'));
    directories.push(directory);
    const datasetPath = path.join(directory, 'candidates.json');
    await writeFile(datasetPath, JSON.stringify(makeDataset()));

    for (const reviewer of ['reviewer-a', 'reviewer-b']) {
      const output = path.join(directory, `${reviewer}.json`);
      const result = runCli([
        'packet',
        '--dataset',
        datasetPath,
        '--reviewer',
        reviewer,
        '--output',
        output,
      ]);
      expect(result.status).toBe(0);
      expect((await stat(output)).mode & 0o777).toBe(0o600);
      const rerun = runCli([
        'packet',
        '--dataset',
        datasetPath,
        '--reviewer',
        reviewer,
        '--output',
        output,
      ]);
      expect(rerun.status).toBe(1);
      expect(rerun.stderr).toContain('Refusing to overwrite');
    }

    const reviewAPath = path.join(directory, 'reviewer-a.json');
    const reviewBPath = path.join(directory, 'reviewer-b.json');
    for (const reviewPath of [reviewAPath, reviewBPath]) {
      const review = JSON.parse(await readFile(reviewPath, 'utf8')) as {
        cases: Array<{ label: string | null }>;
      };
      review.cases[0]!.label = 'compliant';
      await writeFile(reviewPath, JSON.stringify(review));
    }

    const outputPath = path.join(directory, 'labeled.json');
    const merge = runCli([
      'merge',
      '--dataset',
      datasetPath,
      '--review-a',
      reviewAPath,
      '--review-b',
      reviewBPath,
      '--output',
      outputPath,
    ]);
    expect(merge.status).toBe(0);
    const labeled = JSON.parse(await readFile(outputPath, 'utf8'));
    expect(() => validateDataset(labeled)).not.toThrow();
    expect(labeled.cases[0]).toMatchObject({
      label: 'compliant',
      review: {
        reviewers: [
          { id: 'reviewer-a', label: 'compliant' },
          { id: 'reviewer-b', label: 'compliant' },
        ],
        adjudicatedBy: null,
      },
    });
  });
});

function runCli(args: string[]) {
  return spawnSync(process.execPath, [cliPath, ...args], { encoding: 'utf8' });
}

function makeDataset() {
  return {
    schemaVersion: 1,
    id: 'cli-fixture-v1',
    provenance: {
      kind: 'authorized-public',
      repositoryUrl: 'https://github.com/owner/repo',
      revision: 'b'.repeat(40),
      licenseSpdx: 'MIT',
      attributionUrl: 'https://github.com/owner/repo',
    },
    setupSeconds: null,
    cases: [
      {
        id: 'case-1',
        rule: {
          id: 'readme-required',
          text: 'Keep the README in the repository.',
          source: { file: 'AGENTS.md', line: 1 },
          severity: 'error',
          check: { type: 'required-path', path: 'README.md' },
        },
        repositoryFiles: { 'AGENTS.md': 'Keep the README in the repository.\n' },
        changes: { files: [], additions: [], unreadable: [], deleted: [] },
      },
    ],
  };
}
