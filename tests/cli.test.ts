import { execFileSync, spawnSync } from 'node:child_process';
import { mkdir, mkdtemp, readFile, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterEach, describe, expect, it } from 'vitest';
import { parse } from 'yaml';
import { removeDirectory } from './helpers.js';

const directories: string[] = [];
const cli = fileURLToPath(new URL('../packages/cli/dist/cli.js', import.meta.url));
afterEach(async () => Promise.all(directories.splice(0).map(removeDirectory)));

async function repo(): Promise<string> {
  const root = await mkdtemp(path.join(os.tmpdir(), 'receipt-cli-'));
  directories.push(root);
  execFileSync('git', ['init', '--quiet'], { cwd: root });
  execFileSync('git', ['config', 'user.name', 'Receipt CLI Tests'], { cwd: root });
  execFileSync('git', ['config', 'user.email', 'receipt-cli-tests@example.invalid'], { cwd: root });
  return root;
}

function run(root: string, ...args: string[]) {
  return spawnSync(process.execPath, [cli, ...args, '--root', root], {
    cwd: root,
    encoding: 'utf8',
  });
}

describe('CLI workflow', () => {
  it('initializes, discovers, extracts pending candidates, and validates the human-reviewed lockfile', async () => {
    const root = await repo();
    expect(run(root, 'init').status).toBe(0);
    await writeFile(path.join(root, 'AGENTS.md'), 'Always avoid TODO markers in source code.\n');
    const discovered = run(root, 'discover');
    expect(discovered.stdout).toContain('AGENTS.md');

    const extracted = run(root, 'extract');
    expect(extracted.status).toBe(0);
    const draft = parse(await readFile(path.join(root, 'rules.candidates.yaml'), 'utf8')) as {
      reviewRequired: boolean;
      candidates: Array<{ review: string }>;
    };
    expect(draft.reviewRequired).toBe(true);
    expect(draft.candidates[0]?.review).toBe('pending');
    expect(run(root, 'extract').status).toBe(2);
    expect(run(root, 'extract', '--force').status).toBe(0);

    await writeFile(
      path.join(root, 'rules.lock.yaml'),
      [
        'version: 1',
        'rules:',
        '  - id: no-todo',
        '    text: Avoid TODO markers',
        '    source: { file: AGENTS.md, line: 1 }',
        '    severity: error',
        '    check:',
        '      type: diff-regex',
        '      pattern: TODO',
        '      paths: ["src/**"]',
        '',
      ].join('\n'),
    );
    execFileSync('git', ['add', 'receipt.yaml', 'rules.lock.yaml', 'AGENTS.md'], { cwd: root });
    execFileSync('git', ['commit', '--quiet', '-m', 'configure Receipt'], { cwd: root });
    const valid = run(root, 'validate');
    expect(valid.status).toBe(0);
  });

  it('emits an evidence-backed violation and applies warn/fail gate exit codes', async () => {
    const root = await repo();
    expect(run(root, 'init').status).toBe(0);
    await writeFile(path.join(root, 'AGENTS.md'), 'Never add TODO markers.\n');
    await writeFile(
      path.join(root, 'rules.lock.yaml'),
      [
        'version: 1',
        'rules:',
        '  - id: no-todo',
        '    text: Avoid TODO markers',
        '    source: { file: AGENTS.md, line: 1 }',
        '    check:',
        '      type: diff-regex',
        '      pattern: TODO',
        '      paths: ["src/**"]',
        '',
      ].join('\n'),
    );
    execFileSync('git', ['add', '.'], { cwd: root });
    execFileSync('git', ['commit', '--quiet', '-m', 'configure Receipt'], { cwd: root });
    await mkdir(path.join(root, 'src'));
    await writeFile(path.join(root, 'src', 'index.ts'), '// TODO: remove this\n');
    const eventPath = path.join(root, 'event.json');
    await writeFile(
      eventPath,
      JSON.stringify({
        repository: { full_name: 'acme/widget' },
        pull_request: {
          number: 42,
          html_url: 'https://github.com/acme/widget/pull/42',
          base: { sha: 'a'.repeat(40) },
          head: { sha: 'b'.repeat(40) },
        },
      }),
    );
    const warningMode = run(root, 'check', '--github-event', eventPath);
    expect(warningMode.status).toBe(0);
    expect(warningMode.stdout).toContain('FAIL no-todo');
    const receipt = JSON.parse(await readFile(path.join(root, 'receipt.json'), 'utf8')) as {
      findings: Array<{
        state: string;
        source: { file: string; line: number };
        evidence: Array<{ file: string; line?: number }>;
      }>;
      repository: string;
      pullRequest: { number: number; headSha: string; baseSha: string; url: string } | null;
    };
    expect(receipt.repository).toBe('acme/widget');
    expect(receipt.pullRequest).toEqual({
      number: 42,
      url: 'https://github.com/acme/widget/pull/42',
      baseSha: 'a'.repeat(40),
      headSha: 'b'.repeat(40),
    });
    expect(receipt.findings[0]).toMatchObject({
      state: 'fail',
      source: { file: 'AGENTS.md', line: 1 },
      evidence: [{ file: 'src/index.ts', line: 1 }],
    });
    const sarif = JSON.parse(await readFile(path.join(root, 'receipt.sarif'), 'utf8')) as {
      runs: Array<{ results: Array<{ ruleId: string }> }>;
    };
    expect(sarif.runs[0]?.results[0]?.ruleId).toBe('no-todo');

    await writeFile(path.join(root, 'receipt.yaml'), 'version: 1\ngate: fail\n');
    const failMode = run(root, 'check');
    expect(failMode.status).toBe(1);
    const overriddenWarning = run(root, 'check', '--gate', 'warn');
    expect(overriddenWarning.status).toBe(0);
    expect(JSON.parse(await readFile(path.join(root, 'receipt.json'), 'utf8')).gate).toBe('warn');
    expect(run(root, 'check', '--gate', 'invalid').status).toBe(2);
  });

  it('applies receipt.yaml agent patterns to GitHub event attribution', async () => {
    const root = await repo();
    expect(run(root, 'init').status).toBe(0);
    await writeFile(path.join(root, 'AGENTS.md'), 'Always keep a valid README.\n');
    await writeFile(path.join(root, 'README.md'), '# Example\n');
    await writeFile(
      path.join(root, 'rules.lock.yaml'),
      JSON.stringify({
        version: 1,
        rules: [
          {
            id: 'readme-required',
            text: 'Keep a README file',
            source: { file: 'AGENTS.md', line: 1 },
            severity: 'error',
            check: { type: 'required-path', path: 'README.md' },
          },
        ],
      }),
    );
    await writeFile(
      path.join(root, 'receipt.yaml'),
      [
        'version: 1',
        'ignoredPaths: [event.json, receipt.json, receipt.sarif]',
        'agentPatterns:',
        '  - agent: custom-bot',
        '    source: bot-login',
        '    pattern: company-agent[bot]',
        '',
      ].join('\n'),
    );
    execFileSync('git', ['add', '.'], { cwd: root });
    execFileSync('git', ['commit', '--quiet', '-m', 'configure custom attribution'], { cwd: root });
    await writeFile(
      path.join(root, 'event.json'),
      JSON.stringify({ pull_request: { user: { type: 'Bot', login: 'company-agent[bot]' } } }),
    );

    expect(run(root, 'check', '--github-event', path.join(root, 'event.json')).status).toBe(0);
    const receipt = JSON.parse(await readFile(path.join(root, 'receipt.json'), 'utf8')) as {
      agent: { value: string; confidence: string; evidence: string[] };
    };
    expect(receipt.agent).toMatchObject({
      value: 'custom-bot',
      confidence: 'probable',
      evidence: ['configured bot login pattern: custom-bot'],
    });
  });

  it('uses configured instruction globs and refuses a zero-rule verification', async () => {
    const root = await repo();
    expect(run(root, 'init').status).toBe(0);
    await mkdir(path.join(root, 'policies'));
    await writeFile(path.join(root, 'AGENTS.md'), 'Always avoid TODO markers.\n');
    await writeFile(
      path.join(root, 'policies', 'team.rules'),
      'Never add inline secrets to source.\n',
    );
    await writeFile(
      path.join(root, 'receipt.yaml'),
      'version: 1\ninstructionSources:\n  - policies/*.rules\n',
    );
    const discovered = run(root, 'discover');
    expect(discovered.stdout).toContain('policies/team.rules');
    expect(discovered.stdout).not.toContain('AGENTS.md');

    const unchecked = run(root, 'check');
    expect(unchecked.status).toBe(2);
    expect(unchecked.stderr).toContain('No approved rules are configured');
  });

  it('exports a reproducible public scan only after explicit license and policy confirmation', async () => {
    const root = await repo();
    await writeFile(
      path.join(root, 'AGENTS.md'),
      'Always include focused tests for source changes.\n',
    );
    execFileSync('git', ['remote', 'add', 'origin', 'https://github.com/receipt-fixtures/rules'], {
      cwd: root,
    });
    execFileSync('git', ['add', 'AGENTS.md'], { cwd: root });
    execFileSync('git', ['commit', '--quiet', '-m', 'add research instruction fixture'], {
      cwd: root,
    });
    const args = [
      'scan',
      '--source-url',
      'https://github.com/receipt-fixtures/rules',
      '--license-spdx',
      'MIT',
    ];
    expect(run(root, ...args).status).toBe(2);
    const scanned = run(root, ...args, '--confirm-public-license-and-policy');
    expect(scanned.status).toBe(0);
    const report = JSON.parse(scanned.stdout) as {
      source: { revision: string; licenseSpdx: string };
      candidateCount: number;
      candidates: Array<{ review: string }>;
    };
    expect(report).toMatchObject({
      source: { licenseSpdx: 'MIT' },
      candidateCount: 1,
      candidates: [{ review: 'pending' }],
    });
    expect(report.source.revision).toMatch(/^[a-f0-9]{40}$/u);
    const csv = run(root, ...args, '--confirm-public-license-and-policy', '--format', 'csv');
    expect(csv.status).toBe(0);
    expect(csv.stdout).toContain('candidateId');
  });
});
