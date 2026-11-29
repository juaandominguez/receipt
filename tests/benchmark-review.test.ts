import { describe, expect, it } from 'vitest';
import {
  createAdjudicationPacket,
  createReviewPacket,
  mergeReviewPackets,
} from '../scripts/benchmark-review.mjs';

const datasetSha256 = 'a'.repeat(64);

function makeDataset() {
  return {
    schemaVersion: 1,
    id: 'review-fixture-v1',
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

function reviewedPair(dataset, labelA, labelB) {
  const a = createReviewPacket(dataset, datasetSha256, 'reviewer-a');
  const b = createReviewPacket(dataset, datasetSha256, 'reviewer-b');
  a.cases[0].label = labelA;
  b.cases[0].label = labelB;
  return [a, b];
}

describe('benchmark human review workflow', () => {
  it('creates separate packets without leaking labels or authorization notes', () => {
    const dataset = makeDataset();
    dataset.provenance.authorization = 'private note that must not leave the owner';
    dataset.cases[0].label = 'violation';
    const packet = createReviewPacket(dataset, datasetSha256, 'reviewer-a');
    expect(packet.cases[0].label).toBeNull();
    expect(packet).not.toHaveProperty('provenance');
    expect(JSON.stringify(packet)).not.toContain('private note');
  });

  it('requires a third reviewer when labels disagree and records the adjudication', () => {
    const dataset = makeDataset();
    const [a, b] = reviewedPair(dataset, 'violation', 'compliant');
    expect(() => mergeReviewPackets(dataset, datasetSha256, a, b)).toThrow(
      /Third-review adjudication is required/,
    );
    const adjudication = createAdjudicationPacket(dataset, datasetSha256, a, b, 'reviewer-c');
    adjudication.cases[0].label = 'ambiguous';
    const [labeled] = mergeReviewPackets(dataset, datasetSha256, a, b, adjudication).cases;
    expect(labeled.label).toBe('ambiguous');
    expect(labeled.review).toEqual({
      reviewers: [
        { id: 'reviewer-a', label: 'violation' },
        { id: 'reviewer-b', label: 'compliant' },
      ],
      adjudicatedBy: 'reviewer-c',
    });
  });

  it('merges agreement without an adjudicator', () => {
    const dataset = makeDataset();
    const [a, b] = reviewedPair(dataset, 'compliant', 'compliant');
    const [labeled] = mergeReviewPackets(dataset, datasetSha256, a, b).cases;
    expect(labeled.label).toBe('compliant');
    expect(labeled.review.adjudicatedBy).toBeNull();
  });

  it('rejects mismatched inputs, repeated reviewers, and altered review context', () => {
    const dataset = makeDataset();
    const [a, b] = reviewedPair(dataset, 'violation', 'violation');
    expect(() => mergeReviewPackets(dataset, 'c'.repeat(64), a, b)).toThrow(
      /does not match this exact candidate dataset/,
    );
    b.reviewerId = a.reviewerId;
    expect(() => mergeReviewPackets(dataset, datasetSha256, a, b)).toThrow(
      /must have distinct IDs/,
    );
    b.reviewerId = 'reviewer-b';
    b.cases[0].rule.text = 'Changed context';
    expect(() => mergeReviewPackets(dataset, datasetSha256, a, b)).toThrow(
      /Reviewer context was changed/,
    );
  });
});
