import { createHash, randomUUID } from 'node:crypto';
import { Console } from 'node:console';
import { link, lstat, mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';
import process from 'node:process';
import { pathToFileURL } from 'node:url';
import { isDeepStrictEqual } from 'node:util';
import { validateDataset } from './benchmark-lib.mjs';

const LABELS = new Set(['violation', 'compliant', 'ambiguous']);
const ID_PATTERN = /^[A-Za-z0-9][A-Za-z0-9._-]{0,63}$/u;
const MAX_FILE_BYTES = 50 * 1024 * 1024;
const console = new Console(process.stdout, process.stderr);

export function createReviewPacket(dataset, datasetSha256, reviewerId) {
  validateCandidateDataset(dataset);
  validateSha256(datasetSha256);
  validateReviewerId(reviewerId, 'reviewer');
  return {
    schemaVersion: 1,
    datasetId: dataset.id,
    datasetSha256,
    reviewerId,
    instruction: 'Independently decide whether each changed artifact violates its approved rule.',
    cases: dataset.cases.map((sample) => ({
      id: sample.id,
      rule: cloneJson(sample.rule),
      repositoryFiles: cloneJson(sample.repositoryFiles),
      changes: cloneJson(sample.changes),
      label: null,
    })),
  };
}

export function createAdjudicationPacket(dataset, datasetSha256, reviewA, reviewB, adjudicatorId) {
  validateCandidateDataset(dataset);
  validateSha256(datasetSha256);
  const [a, b] = validateReviewPair(dataset, datasetSha256, reviewA, reviewB);
  validateReviewerId(adjudicatorId, 'adjudicator');
  if (adjudicatorId === a.reviewerId || adjudicatorId === b.reviewerId)
    throw new Error('The adjudicator must be distinct from both reviewers.');
  const byA = new Map(a.cases.map((sample) => [sample.id, sample.label]));
  const byB = new Map(b.cases.map((sample) => [sample.id, sample.label]));
  const cases = dataset.cases
    .filter((sample) => byA.get(sample.id) !== byB.get(sample.id))
    .map((sample) => ({
      id: sample.id,
      rule: cloneJson(sample.rule),
      repositoryFiles: cloneJson(sample.repositoryFiles),
      changes: cloneJson(sample.changes),
      reviewerLabels: [
        { id: a.reviewerId, label: byA.get(sample.id) },
        { id: b.reviewerId, label: byB.get(sample.id) },
      ],
      label: null,
    }));
  if (cases.length === 0)
    throw new Error('The reviewers agree on every case; no adjudication is needed.');
  return {
    schemaVersion: 1,
    datasetId: dataset.id,
    datasetSha256,
    adjudicatorId,
    cases,
  };
}

export function mergeReviewPackets(dataset, datasetSha256, reviewA, reviewB, adjudication) {
  validateCandidateDataset(dataset);
  validateSha256(datasetSha256);
  const [a, b] = validateReviewPair(dataset, datasetSha256, reviewA, reviewB);
  const byA = new Map(a.cases.map((sample) => [sample.id, sample.label]));
  const byB = new Map(b.cases.map((sample) => [sample.id, sample.label]));
  const disagreements = dataset.cases.filter((sample) => byA.get(sample.id) !== byB.get(sample.id));
  const finalLabels = new Map();
  let adjudicatorId = null;

  if (disagreements.length > 0) {
    if (!adjudication)
      throw new Error(
        'Third-review adjudication is required for: ' +
          disagreements.map((sample) => sample.id).join(', '),
      );
    validateAdjudication(dataset, datasetSha256, adjudication, disagreements, a, b);
    if (adjudication.adjudicatorId === a.reviewerId || adjudication.adjudicatorId === b.reviewerId)
      throw new Error('The adjudicator must be distinct from both reviewers.');
    adjudicatorId = adjudication.adjudicatorId;
    for (const item of adjudication.cases) finalLabels.set(item.id, item.label);
  } else if (adjudication) {
    throw new Error('Adjudication was supplied, but the two reviewers agree on every case.');
  }

  const labeledDataset = {
    ...dataset,
    cases: dataset.cases.map((sample) => {
      const labelA = byA.get(sample.id);
      const labelB = byB.get(sample.id);
      const disputed = labelA !== labelB;
      return {
        ...sample,
        label: disputed ? finalLabels.get(sample.id) : labelA,
        review: {
          reviewers: [
            { id: a.reviewerId, label: labelA },
            { id: b.reviewerId, label: labelB },
          ],
          adjudicatedBy: disputed ? adjudicatorId : null,
        },
      };
    }),
  };
  validateDataset(labeledDataset);
  return labeledDataset;
}

async function main(args) {
  const [command, ...rest] = args;
  if (!['packet', 'adjudication', 'merge'].includes(command))
    throw new Error(
      'Usage: benchmark-review.mjs packet|adjudication|merge --dataset <file> [options]',
    );
  const options = parseOptions(rest);
  const datasetPath = required(options, 'dataset');
  const datasetBytes = await readRegularFile(datasetPath);
  const dataset = JSON.parse(datasetBytes.toString('utf8'));
  const datasetSha256 = createHash('sha256').update(datasetBytes).digest('hex');
  const output = required(options, 'output');

  if (command === 'packet') {
    ensureOnly(options, ['dataset', 'reviewer', 'output']);
    const packet = createReviewPacket(dataset, datasetSha256, required(options, 'reviewer'));
    await writeNewFile(output, packet);
    console.log(`Review packet written for ${packet.cases.length} cases.`);
    return;
  }

  const reviewA = JSON.parse(
    (await readRegularFile(required(options, 'review-a'))).toString('utf8'),
  );
  const reviewB = JSON.parse(
    (await readRegularFile(required(options, 'review-b'))).toString('utf8'),
  );
  if (command === 'adjudication') {
    ensureOnly(options, ['dataset', 'review-a', 'review-b', 'adjudicator', 'output']);
    const packet = createAdjudicationPacket(
      dataset,
      datasetSha256,
      reviewA,
      reviewB,
      required(options, 'adjudicator'),
    );
    await writeNewFile(output, packet);
    console.log(`Adjudication packet written for ${packet.cases.length} disagreements.`);
    return;
  }

  ensureOnly(options, ['dataset', 'review-a', 'review-b', 'adjudication', 'output']);
  const adjudication = options.has('adjudication')
    ? JSON.parse((await readRegularFile(options.get('adjudication'))).toString('utf8'))
    : undefined;
  const labeled = mergeReviewPackets(dataset, datasetSha256, reviewA, reviewB, adjudication);
  await writeNewFile(output, labeled);
  console.log(`Labeled dataset written with ${labeled.cases.length} reviewed cases.`);
}

function validateCandidateDataset(dataset) {
  if (dataset?.provenance?.kind === 'synthetic-smoke')
    throw new Error('Synthetic smoke data cannot enter the human review workflow.');
  validateDataset(dataset, { requireReviews: false });
  if (!['authorized-private', 'authorized-public'].includes(dataset.provenance.kind))
    throw new Error(
      'Candidate dataset must use authorized-private or authorized-public provenance.',
    );
}

function validateReviewPair(dataset, datasetSha256, reviewA, reviewB) {
  validateReviewPacket(dataset, datasetSha256, reviewA);
  validateReviewPacket(dataset, datasetSha256, reviewB);
  if (reviewA.reviewerId === reviewB.reviewerId)
    throw new Error('The two independent reviewers must have distinct IDs.');
  return [reviewA, reviewB];
}

function validateReviewPacket(dataset, datasetSha256, packet) {
  if (
    !packet ||
    packet.schemaVersion !== 1 ||
    packet.datasetId !== dataset.id ||
    packet.datasetSha256 !== datasetSha256
  )
    throw new Error('Review packet does not match this exact candidate dataset.');
  validateReviewerId(packet.reviewerId, 'reviewer');
  if (!Array.isArray(packet.cases) || packet.cases.length !== dataset.cases.length)
    throw new Error('Review packet case list does not match the candidate dataset.');
  for (const [index, sample] of dataset.cases.entries()) {
    const reviewed = packet.cases[index];
    if (!reviewed || reviewed.id !== sample.id)
      throw new Error('Review packet case order or IDs differ from the candidate dataset.');
    if (!hasCandidateContext(reviewed, sample))
      throw new Error(`Reviewer context was changed for case ${sample.id}.`);
    if (!LABELS.has(reviewed.label))
      throw new Error(`Reviewer ${packet.reviewerId} has not labeled case ${sample.id}.`);
    if (
      packet.instruction !==
      'Independently decide whether each changed artifact violates its approved rule.'
    )
      throw new Error('Review packet instruction is missing or unsupported.');
  }
}

function validateAdjudication(dataset, datasetSha256, packet, disagreements, reviewA, reviewB) {
  if (
    !packet ||
    packet.schemaVersion !== 1 ||
    packet.datasetId !== dataset.id ||
    packet.datasetSha256 !== datasetSha256
  )
    throw new Error('Adjudication packet does not match this exact candidate dataset.');
  validateReviewerId(packet.adjudicatorId, 'adjudicator');
  if (!Array.isArray(packet.cases) || packet.cases.length !== disagreements.length)
    throw new Error('Adjudication packet must contain exactly the disagreement cases.');
  const labelsA = new Map(reviewA.cases.map((sample) => [sample.id, sample.label]));
  const labelsB = new Map(reviewB.cases.map((sample) => [sample.id, sample.label]));
  for (const [index, sample] of disagreements.entries()) {
    const adjudicated = packet.cases[index];
    if (!adjudicated || adjudicated.id !== sample.id)
      throw new Error('Adjudication cases must match the disagreement list in dataset order.');
    if (
      !hasCandidateContext(adjudicated, sample) ||
      !Array.isArray(adjudicated.reviewerLabels) ||
      adjudicated.reviewerLabels.length !== 2 ||
      adjudicated.reviewerLabels[0]?.id !== reviewA.reviewerId ||
      adjudicated.reviewerLabels[0]?.label !== labelsA.get(sample.id) ||
      adjudicated.reviewerLabels[1]?.id !== reviewB.reviewerId ||
      adjudicated.reviewerLabels[1]?.label !== labelsB.get(sample.id)
    )
      throw new Error(
        `Adjudication context or reviewer labels were changed for case ${sample.id}.`,
      );
    if (!LABELS.has(adjudicated.label))
      throw new Error(`Adjudicator has not labeled case ${sample.id}.`);
  }
}

function hasCandidateContext(packetCase, candidateCase) {
  return (
    isDeepStrictEqual(packetCase.rule, candidateCase.rule) &&
    isDeepStrictEqual(packetCase.repositoryFiles, candidateCase.repositoryFiles) &&
    isDeepStrictEqual(packetCase.changes, candidateCase.changes)
  );
}

function cloneJson(value) {
  return JSON.parse(JSON.stringify(value));
}

function validateReviewerId(value, label) {
  if (typeof value !== 'string' || !ID_PATTERN.test(value))
    throw new Error(
      `${label} ID must be 1-64 characters of letters, digits, dot, underscore, or hyphen.`,
    );
}

function validateSha256(value) {
  if (typeof value !== 'string' || !/^[a-f0-9]{64}$/u.test(value))
    throw new Error('Candidate dataset SHA-256 is malformed.');
}

function parseOptions(args) {
  const options = new Map();
  for (let index = 0; index < args.length; index += 1) {
    const key = args[index];
    if (!key.startsWith('--')) throw new Error(`Unexpected argument: ${key}`);
    const name = key.slice(2);
    if (options.has(name)) throw new Error(`Option repeated: ${key}`);
    const value = args[++index];
    if (!value || value.startsWith('--')) throw new Error(`Option needs a value: ${key}`);
    options.set(name, value);
  }
  return options;
}

function required(options, name) {
  const value = options.get(name);
  if (!value) throw new Error(`Missing required option: --${name}`);
  return value;
}

function ensureOnly(options, allowed) {
  for (const key of options.keys())
    if (!allowed.includes(key)) throw new Error(`Unsupported option: --${key}`);
}

async function readRegularFile(file) {
  const info = await lstat(file);
  if (!info.isFile() || info.size > MAX_FILE_BYTES)
    throw new Error(`Input must be a regular file no larger than ${MAX_FILE_BYTES} bytes: ${file}`);
  return readFile(file);
}

async function writeNewFile(file, value) {
  const target = path.resolve(file);
  const temporary = target + '.' + process.pid + '.' + randomUUID() + '.tmp';
  await mkdir(path.dirname(target), { recursive: true });
  try {
    await writeFile(temporary, JSON.stringify(value, null, 2) + '\n', {
      encoding: 'utf8',
      flag: 'wx',
      mode: 0o600,
    });
    await link(temporary, target);
  } catch (error) {
    if (error?.code === 'EEXIST')
      throw new Error(`Refusing to overwrite existing file: ${target}`, { cause: error });
    throw error;
  } finally {
    await rm(temporary, { force: true }).catch(() => undefined);
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) {
  main(process.argv.slice(2)).catch((error) => {
    console.error(`benchmark-review: ${error instanceof Error ? error.message : String(error)}`);
    process.exitCode = 1;
  });
}
