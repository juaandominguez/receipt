import { describe, expect, it } from 'vitest';
import { makeReceipt, toSarif } from '@receipt/core';

describe('receipt output', () => {
  it('counts every result state and retains source references', () => {
    const findings = [
      {
        ruleId: 'pass',
        source: { file: 'AGENTS.md', line: 1 },
        state: 'pass' as const,
        severity: 'error' as const,
        message: 'ok',
        evidence: [],
        confidence: 'deterministic' as const,
      },
      {
        ruleId: 'fail',
        source: { file: 'AGENTS.md', line: 2 },
        state: 'fail' as const,
        severity: 'warning' as const,
        message: 'bad',
        evidence: [{ file: 'src/a.ts', line: 4, text: 'TODO' }],
        confidence: 'deterministic' as const,
      },
      {
        ruleId: 'na',
        source: { file: 'AGENTS.md', line: 3 },
        state: 'not-applicable' as const,
        severity: 'info' as const,
        message: 'not relevant',
        evidence: [],
        confidence: 'deterministic' as const,
      },
      {
        ruleId: 'unknown',
        source: { file: 'AGENTS.md', line: 4 },
        state: 'cannot-verify' as const,
        severity: 'error' as const,
        message: 'uncertain',
        evidence: [],
        confidence: 'deterministic' as const,
      },
    ];
    const receipt = makeReceipt('fixture', 'deadbeef', findings, 'warn');
    expect(receipt.counts).toEqual({ pass: 1, fail: 1, 'not-applicable': 1, 'cannot-verify': 1 });
    expect(receipt.findings[1]?.source).toEqual({ file: 'AGENTS.md', line: 2 });
    expect(receipt.agent.value).toBe('unknown');
  });

  it('includes failed evidence and severity in SARIF while omitting passes', () => {
    const fail = {
      ruleId: 'no-todo',
      source: { file: 'docs/Team Guide.md', line: 5 },
      state: 'fail' as const,
      severity: 'error' as const,
      message: 'TODO marker found',
      evidence: [{ file: 'src/a.ts', line: 9, text: 'TODO' }],
      confidence: 'deterministic' as const,
    };
    const pass = {
      ...fail,
      ruleId: 'clean',
      state: 'pass' as const,
      message: 'No marker',
      evidence: [],
    };
    const output = toSarif(makeReceipt('fixture', null, [fail, pass], 'warn')) as {
      runs: Array<{
        results: Array<{
          ruleId: string;
          level: string;
          locations: Array<{ physicalLocation: { artifactLocation: { uri: string } } }>;
          relatedLocations: Array<{ physicalLocation: { artifactLocation: { uri: string } } }>;
        }>;
      }>;
    };
    expect(output.runs[0]?.results).toEqual([
      expect.objectContaining({
        ruleId: 'no-todo',
        level: 'error',
        locations: [
          expect.objectContaining({
            physicalLocation: { artifactLocation: { uri: 'src/a.ts' }, region: { startLine: 9 } },
          }),
        ],
        relatedLocations: [
          expect.objectContaining({
            physicalLocation: {
              artifactLocation: { uri: 'docs/Team%20Guide.md' },
              region: { startLine: 5 },
            },
          }),
        ],
      }),
    ]);
  });

  it('maps non-error severity and omits evidence without a file or line', () => {
    const warning = {
      ruleId: 'uncertain',
      source: { file: 'AGENTS.md', line: 8 },
      state: 'cannot-verify' as const,
      severity: 'warning' as const,
      message: 'Could not verify the rule',
      evidence: [{ text: 'Required file was unavailable' }],
      confidence: 'deterministic' as const,
    };
    const info = {
      ruleId: 'informational',
      source: { file: 'AGENTS.md', line: 9 },
      state: 'fail' as const,
      severity: 'info' as const,
      message: 'Informational finding',
      evidence: [{ file: 'docs/guide.md', text: 'Relevant text' }],
      confidence: 'deterministic' as const,
    };
    const output = toSarif(makeReceipt('fixture', null, [warning, info], 'warn')) as {
      runs: Array<{
        results: Array<{
          ruleId: string;
          level: string;
          locations: Array<{
            physicalLocation: {
              artifactLocation: { uri: string };
              region?: { startLine: number };
            };
          }>;
        }>;
      }>;
    };
    const results = output.runs[0]!.results;
    expect(results.find((item) => item.ruleId === 'uncertain')).toMatchObject({
      level: 'warning',
      locations: [],
    });
    const informational = results.find((item) => item.ruleId === 'informational');
    expect(informational?.level).toBe('note');
    expect(informational?.locations[0]?.physicalLocation).toEqual({
      artifactLocation: { uri: 'docs/guide.md' },
    });
  });
});
