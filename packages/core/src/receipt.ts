import type { Agent, Finding, PullRequest, Receipt } from '@receipt/schema';

export function makeReceipt(
  repository: string,
  commit: string | null,
  findings: Finding[],
  gate: Receipt['gate'],
  agent: Agent = { value: 'unknown', confidence: 'unknown', evidence: [] },
  pullRequest: PullRequest | null = null,
): Receipt {
  const counts: Receipt['counts'] = { pass: 0, fail: 0, 'not-applicable': 0, 'cannot-verify': 0 };
  for (const item of findings) counts[item.state] += 1;
  return {
    schemaVersion: 1,
    repository,
    commit,
    pullRequest,
    agent,
    generatedAt: new Date().toISOString(),
    findings,
    counts,
    gate,
  };
}

export function toSarif(receipt: Receipt): object {
  const rules = new Map(receipt.findings.map((item) => [item.ruleId, item]));
  const uri = (file: string): string => file.split('/').map(encodeURIComponent).join('/');
  return {
    version: '2.1.0',
    $schema: 'https://json.schemastore.org/sarif-2.1.0.json',
    runs: [
      {
        tool: {
          driver: {
            name: 'Receipt',
            rules: [...rules.values()].map((item) => ({
              id: item.ruleId,
              shortDescription: { text: item.message },
            })),
          },
        },
        results: receipt.findings
          .filter((item) => item.state === 'fail' || item.state === 'cannot-verify')
          .map((item) => ({
            ruleId: item.ruleId,
            level:
              item.severity === 'error'
                ? 'error'
                : item.severity === 'warning'
                  ? 'warning'
                  : 'note',
            message: { text: item.message },
            properties: { state: item.state, confidence: item.confidence },
            relatedLocations: [
              {
                id: 0,
                physicalLocation: {
                  artifactLocation: { uri: uri(item.source.file) },
                  region: { startLine: item.source.line },
                },
                message: { text: 'Approved rule source.' },
              },
            ],
            locations: item.evidence
              .filter((e) => e.file)
              .map((e) => ({
                physicalLocation: {
                  artifactLocation: { uri: uri(e.file) },
                  ...(e.line ? { region: { startLine: e.line } } : {}),
                },
                message: { text: e.text },
              })),
          })),
      },
    ],
  };
}
