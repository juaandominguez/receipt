import { describe, expect, it } from 'vitest';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { configSchema, rulesFileSchema } from '@receipt/schema';

describe('shared schemas', () => {
  it('applies conservative configuration defaults', () => {
    expect(configSchema.parse({ version: 1 })).toMatchObject({
      gate: 'warn',
      agentPatterns: [],
      ignoredPaths: expect.arrayContaining(['receipt.json', 'receipt.sarif']),
    });
  });

  it('validates literal agent patterns and rejects conflicting source mappings', () => {
    expect(
      configSchema.parse({
        version: 1,
        agentPatterns: [
          { agent: 'tabby', source: 'bot-login', pattern: 'tabby[bot]' },
          { agent: 'tabby', source: 'branch', pattern: 'tabby/' },
        ],
      }).agentPatterns,
    ).toHaveLength(2);
    expect(
      configSchema.safeParse({
        version: 1,
        agentPatterns: [
          { agent: 'tabby', source: 'bot-login', pattern: 'shared-bot' },
          { agent: 'cursor', source: 'bot-login', pattern: 'SHARED-BOT' },
        ],
      }).success,
    ).toBe(false);
    expect(
      configSchema.safeParse({
        version: 1,
        agentPatterns: [{ agent: 'tabby', source: 'branch', pattern: 'ab' }],
      }).success,
    ).toBe(false);
    expect(
      configSchema.safeParse({
        version: 1,
        agentPatterns: [{ agent: 'tabby', source: 'branch', pattern: 'tabby\n/feature' }],
      }).success,
    ).toBe(false);
  });

  it('rejects duplicate rule IDs with a useful validation issue', () => {
    const entry = {
      id: 'same-id',
      text: 'Do not add a TODO marker',
      source: { file: 'AGENTS.md', line: 3 },
      check: { type: 'diff-regex', pattern: 'TODO' },
    };
    const result = rulesFileSchema.safeParse({ version: 1, rules: [entry, entry] });
    expect(result.success).toBe(false);
    if (!result.success) expect(result.error.issues[0]?.message).toContain('Duplicate rule id');
  });

  it('rejects unknown check types instead of silently accepting them', () => {
    const result = rulesFileSchema.safeParse({
      version: 1,
      rules: [
        {
          id: 'unknown',
          text: 'No silent pass',
          source: { file: 'AGENTS.md', line: 1 },
          check: { type: 'llm' },
        },
      ],
    });
    expect(result.success).toBe(false);
  });

  it('rejects absolute and parent-traversing rule source paths', () => {
    const result = rulesFileSchema.safeParse({
      version: 1,
      rules: [
        {
          id: 'unsafe-source',
          text: 'Keep paths repository-relative',
          source: { file: '../private/AGENTS.md', line: 1 },
          check: { type: 'required-path', path: 'README.md' },
        },
      ],
    });
    expect(result.success).toBe(false);
  });

  it('ships draft 2020-12 JSON Schema artifacts with the custom unique-id constraint documented', async () => {
    const schema = JSON.parse(
      await readFile(path.resolve('schemas/rules-lock.v1.schema.json'), 'utf8'),
    ) as {
      $schema: string;
      properties: { rules: unknown };
      'x-receipt-validation': string[];
    };
    expect(schema.$schema).toBe('https://json-schema.org/draft/2020-12/schema');
    expect(schema.properties.rules).toBeDefined();
    expect(schema['x-receipt-validation']).toContain(
      'Rule ids must be unique within the rules array.',
    );
  });

  it('ships a versioned research scan contract', async () => {
    const schema = JSON.parse(
      await readFile(path.resolve('schemas/research-scan.v1.schema.json'), 'utf8'),
    ) as {
      $schema: string;
      properties: { source: unknown; candidates: unknown; candidateCount: unknown };
    };
    expect(schema.$schema).toBe('https://json-schema.org/draft/2020-12/schema');
    expect(schema.properties.source).toBeDefined();
    expect(schema.properties.candidates).toBeDefined();
    expect(schema.properties.candidateCount).toBeDefined();
  });
});
