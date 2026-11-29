import { createHash } from 'node:crypto';
import { Buffer } from 'node:buffer';
import { lstat, mkdtemp, mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import process from 'node:process';
import { URL } from 'node:url';
import { performance } from 'node:perf_hooks';
import { evaluateRule } from '@receipt/core';
import { ruleSchema } from '@receipt/schema';

const VALID_LABELS = new Set(['violation', 'compliant', 'ambiguous']);
const SAFE_PATH = /^(?!\/)(?!.*(?:^|\/)\.\.(?:\/|$))(?!.*\\)(?!.*\0).+$/;

export async function runBenchmark(datasetPath) {
  const datasetInfo = await lstat(datasetPath);
  if (!datasetInfo.isFile()) throw new Error('Benchmark dataset must be a regular file.');
  if (datasetInfo.size > 50 * 1024 * 1024) throw new Error('Benchmark dataset exceeds 50 MiB.');
  const raw = await readFile(datasetPath, 'utf8');
  const dataset = JSON.parse(raw);
  validateDataset(dataset);
  const datasetSha256 = createHash('sha256').update(canonicalize(dataset)).digest('hex');
  const temporaryRoot = await mkdtemp(path.join(os.tmpdir(), 'receipt-benchmark-'));
  const observed = [];
  const durations = [];

  try {
    for (const [index, sample] of dataset.cases.entries()) {
      const root = path.join(temporaryRoot, String(index));
      await materialize(root, sample.repositoryFiles);
      const changes = {
        files: sample.changes.files,
        additions: sample.changes.additions,
        unreadable: sample.changes.unreadable,
        deleted: new Set(sample.changes.deleted),
        commit: null,
      };
      const started = performance.now();
      const finding = await evaluateRule(root, ruleSchema.parse(sample.rule), changes);
      const elapsedMs = performance.now() - started;
      durations.push(elapsedMs);
      observed.push({
        id: sample.id,
        label: sample.label,
        state: finding.state,
        elapsedMs: round(elapsedMs, 3),
      });
    }
  } finally {
    await rm(temporaryRoot, { recursive: true, force: true });
  }

  const metrics = {
    truePositive: 0,
    falsePositive: 0,
    trueNegative: 0,
    falseNegative: 0,
    abstentions: 0,
    labeledAmbiguous: 0,
  };
  for (const sample of observed) {
    if (sample.label === 'ambiguous') {
      metrics.labeledAmbiguous += 1;
    } else if (sample.state === 'cannot-verify') {
      metrics.abstentions += 1;
    } else {
      const detected = sample.state === 'fail';
      if (sample.label === 'violation' && detected) metrics.truePositive += 1;
      else if (sample.label === 'violation') metrics.falseNegative += 1;
      else if (detected) metrics.falsePositive += 1;
      else metrics.trueNegative += 1;
    }
  }
  const classified =
    metrics.truePositive + metrics.falsePositive + metrics.trueNegative + metrics.falseNegative;
  const falsePositiveRate =
    metrics.falsePositive + metrics.trueNegative === 0
      ? null
      : metrics.falsePositive / (metrics.falsePositive + metrics.trueNegative);
  const criterionMet =
    ['authorized-private', 'authorized-public'].includes(dataset.provenance.kind) &&
    classified >= 200 &&
    falsePositiveRate !== null &&
    falsePositiveRate < 0.1;

  return {
    schemaVersion: 1,
    dataset: {
      id: dataset.id,
      provenance: dataset.provenance.kind,
      ...(dataset.provenance.kind === 'authorized-public'
        ? {
            source: {
              repositoryUrl: dataset.provenance.repositoryUrl,
              revision: dataset.provenance.revision,
              licenseSpdx: dataset.provenance.licenseSpdx,
              attributionUrl: dataset.provenance.attributionUrl,
            },
          }
        : {}),
      sha256: datasetSha256,
      caseCount: observed.length,
      labeledCaseCount: observed.length - metrics.labeledAmbiguous,
      labeledAmbiguousCount: metrics.labeledAmbiguous,
      setupSeconds: dataset.setupSeconds,
    },
    environment: {
      node: process.versions.node,
      platform: process.platform,
      architecture: process.arch,
    },
    metrics: {
      ...metrics,
      classified,
      falsePositiveRate,
      falseNegativeRate:
        metrics.truePositive + metrics.falseNegative === 0
          ? null
          : metrics.falseNegative / (metrics.truePositive + metrics.falseNegative),
      precision:
        metrics.truePositive + metrics.falsePositive === 0
          ? null
          : metrics.truePositive / (metrics.truePositive + metrics.falsePositive),
      recall:
        metrics.truePositive + metrics.falseNegative === 0
          ? null
          : metrics.truePositive / (metrics.truePositive + metrics.falseNegative),
      abstentionRate:
        observed.length - metrics.labeledAmbiguous === 0
          ? null
          : metrics.abstentions / (observed.length - metrics.labeledAmbiguous),
    },
    runtimeMs: {
      mean: durations.length
        ? round(durations.reduce((sum, item) => sum + item, 0) / durations.length, 3)
        : null,
      p50: percentile(durations, 0.5),
      p95: percentile(durations, 0.95),
    },
    releaseCriterion: {
      target:
        'false-positive rate < 10% over at least 200 classified, non-ambiguous human-labeled cases from authorized repositories',
      met: criterionMet,
    },
    cases: observed,
  };
}

export function validateDataset(dataset, { requireReviews = true } = {}) {
  if (
    !dataset ||
    dataset.schemaVersion !== 1 ||
    typeof dataset.id !== 'string' ||
    dataset.id.length > 128
  )
    throw new Error('Benchmark dataset must have schemaVersion 1 and an id.');
  if (
    !dataset.provenance ||
    !['synthetic-smoke', 'authorized-private', 'authorized-public'].includes(
      dataset.provenance.kind,
    )
  )
    throw new Error(
      'Benchmark provenance must be synthetic-smoke, authorized-private, or authorized-public.',
    );
  if (
    dataset.provenance.kind === 'authorized-private' &&
    (typeof dataset.provenance.authorization !== 'string' ||
      dataset.provenance.authorization.length < 8 ||
      dataset.provenance.authorization.length > 500)
  )
    throw new Error('Private benchmark data must record its authorization basis.');
  if (
    dataset.provenance.kind === 'authorized-public' &&
    (!isPublicRepoUrl(dataset.provenance.repositoryUrl) ||
      typeof dataset.provenance.revision !== 'string' ||
      !/^(?:[a-f0-9]{40}|[a-f0-9]{64})$/i.test(dataset.provenance.revision) ||
      typeof dataset.provenance.licenseSpdx !== 'string' ||
      !/^[A-Za-z0-9.+-]{1,64}$/.test(dataset.provenance.licenseSpdx) ||
      !isAttributionUrl(dataset.provenance.repositoryUrl, dataset.provenance.attributionUrl))
  )
    throw new Error(
      'Public benchmark data must record a GitHub repository URL, full revision, SPDX license ID, and repository attribution URL.',
    );
  if (
    dataset.setupSeconds !== null &&
    (!Number.isFinite(dataset.setupSeconds) || dataset.setupSeconds < 0)
  )
    throw new Error('setupSeconds must be a nonnegative measured value or null.');
  if (!Array.isArray(dataset.cases) || dataset.cases.length === 0 || dataset.cases.length > 1000)
    throw new Error('Benchmark dataset must contain between 1 and 1000 cases.');
  const seen = new Set();
  let totalBytes = 0;
  for (const sample of dataset.cases) {
    if (!sample || typeof sample.id !== 'string' || !/^[a-z0-9][a-z0-9._-]{0,63}$/i.test(sample.id))
      throw new Error('Every benchmark case needs a safe unique id.');
    if (seen.has(sample.id)) throw new Error('Duplicate benchmark case id: ' + sample.id);
    seen.add(sample.id);
    if (requireReviews && !VALID_LABELS.has(sample.label))
      throw new Error('Invalid benchmark label for ' + sample.id);
    if (requireReviews && dataset.provenance.kind !== 'synthetic-smoke')
      validateReviewLabels(sample);
    const rule = ruleSchema.parse(sample.rule);
    if (
      !sample.repositoryFiles ||
      typeof sample.repositoryFiles !== 'object' ||
      Array.isArray(sample.repositoryFiles)
    )
      throw new Error('repositoryFiles must be a path-to-text object for ' + sample.id);
    let bytes = 0;
    for (const [file, contents] of Object.entries(sample.repositoryFiles)) {
      validatePath(file);
      if (typeof contents !== 'string') throw new Error('Benchmark files must contain text.');
      const fileBytes = Buffer.byteLength(contents);
      if (fileBytes > 1024 * 1024) throw new Error('Benchmark file exceeds 1 MiB: ' + file);
      bytes += fileBytes;
      if (bytes > 5 * 1024 * 1024) throw new Error('Benchmark fixture exceeds 5 MiB.');
    }
    const source = sample.repositoryFiles[rule.source.file];
    if (typeof source !== 'string' || rule.source.line > source.split(/\r?\n/u).length)
      throw new Error('Benchmark rule source reference is missing in ' + sample.id);
    totalBytes += bytes;
    if (totalBytes > 100 * 1024 * 1024) throw new Error('Benchmark fixtures exceed 100 MiB total.');
    const change = sample.changes;
    if (
      !change ||
      !Array.isArray(change.files) ||
      !Array.isArray(change.additions) ||
      !Array.isArray(change.unreadable) ||
      !Array.isArray(change.deleted)
    )
      throw new Error('Benchmark changes are malformed for ' + sample.id);
    if (
      change.files.length > 10_000 ||
      change.additions.length > 10_000 ||
      change.unreadable.length > 10_000 ||
      change.deleted.length > 10_000
    )
      throw new Error('Benchmark change set exceeds 10,000 entries for ' + sample.id);
    for (const file of [...change.files, ...change.unreadable, ...change.deleted])
      validatePath(file);
    let additionBytes = 0;
    for (const addition of change.additions) {
      validatePath(addition.file);
      if (
        !Number.isSafeInteger(addition.line) ||
        addition.line < 1 ||
        typeof addition.text !== 'string' ||
        addition.text.length > 8192
      )
        throw new Error('Benchmark addition is malformed for ' + sample.id);
      additionBytes += Buffer.byteLength(addition.text);
      if (additionBytes > 8 * 1024 * 1024)
        throw new Error('Benchmark additions exceed 8 MiB for ' + sample.id);
    }
  }
}

function validateReviewLabels(sample) {
  const review = sample.review;
  if (!review || !Array.isArray(review.reviewers) || review.reviewers.length !== 2)
    throw new Error(
      'Authorized benchmark case must contain exactly two independent reviewer labels: ' +
        sample.id,
    );
  if (
    Object.keys(review).some((key) => !['reviewers', 'adjudicatedBy'].includes(key)) ||
    !Object.hasOwn(review, 'adjudicatedBy')
  )
    throw new Error('Benchmark review metadata has unsupported or missing fields for ' + sample.id);
  const [first, second] = review.reviewers;
  for (const reviewer of [first, second]) {
    if (
      !reviewer ||
      Object.keys(reviewer).some((key) => !['id', 'label'].includes(key)) ||
      typeof reviewer.id !== 'string' ||
      !/^[A-Za-z0-9][A-Za-z0-9._-]{0,63}$/.test(reviewer.id) ||
      !VALID_LABELS.has(reviewer.label)
    )
      throw new Error('Benchmark reviewer label is malformed for ' + sample.id);
  }
  if (first.id === second.id)
    throw new Error('Benchmark case reviewers must be distinct: ' + sample.id);
  if (first.label === second.label) {
    if (sample.label !== first.label)
      throw new Error('Final label must match both reviewers for ' + sample.id);
    if (review.adjudicatedBy != null)
      throw new Error('Adjudication is only allowed when reviewers disagree for ' + sample.id);
    return;
  }
  if (
    typeof review.adjudicatedBy !== 'string' ||
    !/^[A-Za-z0-9][A-Za-z0-9._-]{0,63}$/.test(review.adjudicatedBy) ||
    [first.id, second.id].includes(review.adjudicatedBy)
  )
    throw new Error('Reviewer disagreement needs a distinct adjudicator for ' + sample.id);
}

function isPublicRepoUrl(value) {
  if (typeof value !== 'string' || value.length > 500) return false;
  try {
    const url = new URL(value);
    return (
      url.protocol === 'https:' &&
      url.hostname === 'github.com' &&
      !url.username &&
      !url.password &&
      !url.search &&
      !url.hash &&
      /^\/[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/.test(url.pathname)
    );
  } catch {
    return false;
  }
}

function isAttributionUrl(repositoryUrl, attributionUrl) {
  if (typeof attributionUrl !== 'string' || attributionUrl.length > 1000) return false;
  try {
    const repository = new URL(repositoryUrl);
    const attribution = new URL(attributionUrl);
    return (
      attribution.protocol === 'https:' &&
      attribution.origin === repository.origin &&
      !attribution.username &&
      !attribution.password &&
      !attribution.search &&
      !attribution.hash &&
      (attribution.pathname === repository.pathname ||
        attribution.pathname.startsWith(repository.pathname + '/'))
    );
  } catch {
    return false;
  }
}

async function materialize(root, files) {
  await mkdir(root, { recursive: true });
  for (const [relative, contents] of Object.entries(files)) {
    const full = path.resolve(root, relative);
    if (!full.startsWith(root + path.sep))
      throw new Error('Fixture path escaped its temporary root.');
    await mkdir(path.dirname(full), { recursive: true });
    await writeFile(full, contents, { encoding: 'utf8', mode: 0o600, flag: 'wx' });
  }
}

function validatePath(value) {
  if (
    typeof value !== 'string' ||
    value.length > 4096 ||
    !SAFE_PATH.test(value) ||
    value.split('/').some((part) => part === '' || part === '.')
  )
    throw new Error('Benchmark paths must be normalized repository-relative paths.');
}

function canonicalize(value) {
  if (Array.isArray(value)) return '[' + value.map(canonicalize).join(',') + ']';
  if (value && typeof value === 'object')
    return (
      '{' +
      Object.keys(value)
        .sort()
        .map((key) => JSON.stringify(key) + ':' + canonicalize(value[key]))
        .join(',') +
      '}'
    );
  return JSON.stringify(value);
}

function percentile(values, ratio) {
  if (!values.length) return null;
  const sorted = [...values].sort((left, right) => left - right);
  return round(sorted[Math.ceil(sorted.length * ratio) - 1] ?? sorted[0], 3);
}

function round(value, digits) {
  return Number(value.toFixed(digits));
}
