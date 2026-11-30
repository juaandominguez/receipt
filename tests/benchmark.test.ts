import { mkdtemp, readFile, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterEach, describe, expect, it } from 'vitest';
import { runBenchmark, validateDataset } from '../scripts/benchmark-lib.mjs';
import { removeDirectory } from './helpers.js';

const directories: string[] = [];
afterEach(async () => Promise.all(directories.splice(0).map(removeDirectory)));

describe('labeled benchmark runner', () => {
  it('accepts public sources only with reproducible license and revision metadata', async () => {
    const directory = await mkdtemp(path.join(os.tmpdir(), 'receipt-benchmark-public-'));
    directories.push(directory);
    const source = fileURLToPath(new URL('../benchmarks/smoke.v1.json', import.meta.url));
    const dataset = JSON.parse(await readFile(source, 'utf8')) as {
      provenance: Record<string, unknown>;
      cases: Array<{
        label: 'violation' | 'compliant' | 'ambiguous';
        review?: {
          reviewers: Array<{ id: string; label: 'violation' | 'compliant' | 'ambiguous' }>;
          adjudicatedBy: string | null;
        };
      }>;
      [key: string]: unknown;
    };
    dataset.provenance = {
      kind: 'authorized-public',
      repositoryUrl: 'https://github.com/nodejs/undici',
      revision: 'a'.repeat(40),
      licenseSpdx: 'MIT',
      attributionUrl: 'https://github.com/nodejs/undici',
    };
    for (const sample of dataset.cases) {
      sample.review = {
        reviewers: [
          { id: 'reviewer-a', label: sample.label },
          { id: 'reviewer-b', label: sample.label },
        ],
        adjudicatedBy: null,
      };
    }
    expect(() => validateDataset(dataset)).not.toThrow();
    dataset.provenance.attributionUrl =
      'https://github.com/nodejs/undici/blob/' + 'a'.repeat(40) + '/AGENTS.md';
    expect(() => validateDataset(dataset)).not.toThrow();
    dataset.provenance.attributionUrl = 'https://github.com/another-owner/repo';
    expect(() => validateDataset(dataset)).toThrow('repository attribution URL');
    dataset.provenance.attributionUrl = 'https://github.com/nodejs/undici';
    const file = path.join(directory, 'public.json');
    await writeFile(file, JSON.stringify(dataset));
    const report = await runBenchmark(file);
    expect(report.dataset).toMatchObject({
      provenance: 'authorized-public',
      source: {
        repositoryUrl: 'https://github.com/nodejs/undici',
        revision: 'a'.repeat(40),
        licenseSpdx: 'MIT',
        attributionUrl: 'https://github.com/nodejs/undici',
      },
    });
    dataset.provenance.revision = 'main';
    expect(() => validateDataset(dataset)).toThrow('full revision');
  });

  it('requires two distinct labels and adjudication when authorized reviewers disagree', async () => {
    const source = fileURLToPath(new URL('../benchmarks/smoke.v1.json', import.meta.url));
    const dataset = JSON.parse(await readFile(source, 'utf8')) as {
      provenance: Record<string, unknown>;
      cases: Array<{
        id: string;
        label: 'violation' | 'compliant' | 'ambiguous';
        review?: {
          reviewers: Array<{ id: string; label: 'violation' | 'compliant' | 'ambiguous' }>;
          adjudicatedBy: string | null;
        };
      }>;
    };
    dataset.provenance = {
      kind: 'authorized-private',
      authorization: 'Owner-authorized fixture research',
    };
    expect(() => validateDataset(dataset)).toThrow('exactly two independent reviewer labels');
    for (const sample of dataset.cases) {
      sample.review = {
        reviewers: [
          { id: 'reviewer-a', label: sample.label },
          { id: 'reviewer-b', label: sample.label },
        ],
        adjudicatedBy: null,
      };
    }
    const disputed = dataset.cases[0]!;
    disputed.review!.reviewers[1]!.label =
      disputed.label === 'violation' ? 'compliant' : 'violation';
    expect(() => validateDataset(dataset)).toThrow('needs a distinct adjudicator');
    disputed.review!.adjudicatedBy = 'reviewer-c';
    expect(() => validateDataset(dataset)).not.toThrow();
  });

  it('scores synthetic cases and never marks them as a release criterion', async () => {
    const dataset = fileURLToPath(new URL('../benchmarks/smoke.v1.json', import.meta.url));
    const report = await runBenchmark(dataset);
    expect(report).toMatchObject({
      dataset: { provenance: 'synthetic-smoke', caseCount: 14, labeledAmbiguousCount: 1 },
      metrics: {
        truePositive: 7,
        falsePositive: 0,
        trueNegative: 6,
        falseNegative: 0,
        labeledAmbiguous: 1,
      },
      releaseCriterion: { met: false },
    });
    expect(report.dataset.sha256).toMatch(/^[a-f0-9]{64}$/u);
    expect(report.runtimeMs.p95).toBeGreaterThanOrEqual(0);
  });

  it('does not count ambiguous cases or abstentions toward the 200 classified-case gate', async () => {
    const directory = await mkdtemp(path.join(os.tmpdir(), 'receipt-benchmark-gate-'));
    directories.push(directory);
    const source = fileURLToPath(new URL('../benchmarks/smoke.v1.json', import.meta.url));
    type Label = 'violation' | 'compliant' | 'ambiguous';
    type BenchmarkCase = {
      id: string;
      label: Label;
      rule: unknown;
      repositoryFiles: Record<string, string>;
      changes: {
        files: string[];
        additions: Array<{ file: string; line: number; text: string }>;
        unreadable: string[];
        deleted: string[];
      };
      [key: string]: unknown;
    };
    const dataset = JSON.parse(await readFile(source, 'utf8')) as {
      provenance: Record<string, unknown>;
      cases: BenchmarkCase[];
      [key: string]: unknown;
    };
    dataset.provenance = {
      kind: 'authorized-private',
      authorization: 'Owner-authorized synthetic gate test',
    };
    const passing = dataset.cases.find((sample) => sample.id === 'required-file-present')!;
    const abstaining = dataset.cases.find((sample) => sample.id === 'binary-abstention')!;
    const reviewed = (sample: BenchmarkCase, id: string) => ({
      ...structuredClone(sample),
      id,
      review: {
        reviewers: [
          { id: 'reviewer-a', label: sample.label },
          { id: 'reviewer-b', label: sample.label },
        ],
        adjudicatedBy: null,
      },
    });
    dataset.cases = Array.from({ length: 199 }, (_, index) =>
      reviewed({ ...passing, label: 'compliant' }, `passing-${index}`),
    );
    dataset.cases.push(reviewed({ ...abstaining, label: 'compliant' }, 'abstaining-case'));

    const file = path.join(directory, 'authorized-private.json');
    await writeFile(file, JSON.stringify(dataset));
    const report = await runBenchmark(file);
    expect(report.metrics).toMatchObject({ classified: 199, abstentions: 1 });
    expect(report.releaseCriterion.met).toBe(false);

    dataset.cases[199] = reviewed({ ...passing, label: 'compliant' }, 'passing-199');
    await writeFile(file, JSON.stringify(dataset));
    const completeReport = await runBenchmark(file);
    expect(completeReport.metrics.classified).toBe(200);
    expect(completeReport.releaseCriterion.met).toBe(true);
  });

  it('rejects fixture paths that could escape temporary materialization', async () => {
    const directory = await mkdtemp(path.join(os.tmpdir(), 'receipt-benchmark-test-'));
    directories.push(directory);
    const source = fileURLToPath(new URL('../benchmarks/smoke.v1.json', import.meta.url));
    const dataset = JSON.parse(await readFile(source, 'utf8')) as {
      cases: Array<{ repositoryFiles: Record<string, string> }>;
    };
    dataset.cases[0]!.repositoryFiles['../outside.txt'] = 'unsafe';
    const file = path.join(directory, 'unsafe.json');
    await writeFile(file, JSON.stringify(dataset));
    await expect(runBenchmark(file)).rejects.toThrow('normalized repository-relative paths');
  });
});
