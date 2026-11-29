import { mkdtemp, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { ruleSchema, type Rule } from '@receipt/schema';
import type { Changes } from '@receipt/core';

export async function temporaryDirectory(): Promise<string> {
  return mkdtemp(path.join(os.tmpdir(), 'receipt-test-'));
}

export async function removeDirectory(directory: string): Promise<void> {
  await rm(directory, { recursive: true, force: true });
}

export function rule(check: Rule['check'], overrides: Partial<Rule> = {}): Rule {
  return ruleSchema.parse({
    id: 'test-rule',
    text: 'A human-approved test rule',
    source: { file: 'AGENTS.md', line: 1 },
    severity: 'error',
    check,
    ...overrides,
  });
}

export function changeSet(overrides: Partial<Changes> = {}): Changes {
  return {
    files: [],
    additions: [],
    unreadable: [],
    deleted: new Set(),
    commit: 'abc123',
    ...overrides,
  };
}
