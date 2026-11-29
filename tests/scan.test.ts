import { execFileSync } from 'node:child_process';
import { mkdir, mkdtemp, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  researchHistoryToCsv,
  researchScanToCsv,
  scanPublicHistory,
  scanPublicRepository,
  scanRepository,
} from '@receipt/scan';
import { removeDirectory } from './helpers.js';

const directories: string[] = [];
afterEach(async () => Promise.all(directories.splice(0).map(removeDirectory)));

async function repository(): Promise<string> {
  const root = await mkdtemp(path.join(os.tmpdir(), 'receipt-public-scan-'));
  directories.push(root);
  execFileSync('git', ['init', '--quiet'], { cwd: root });
  execFileSync('git', ['config', 'user.name', 'Receipt Scan Tests'], { cwd: root });
  execFileSync('git', ['config', 'user.email', 'receipt-scan-tests@example.invalid'], {
    cwd: root,
  });
  execFileSync('git', ['remote', 'add', 'origin', 'https://github.com/receipt-fixtures/rules'], {
    cwd: root,
  });
  await writeFile(path.join(root, '.gitignore'), '.cursor/\n');
  await writeFile(
    path.join(root, 'AGENTS.md'),
    'Always include focused tests for each source change.\n=Always document safe outputs for scans.\n',
  );
  execFileSync('git', ['add', '.gitignore', 'AGENTS.md'], { cwd: root });
  execFileSync('git', ['commit', '--quiet', '-m', 'add repository instructions'], { cwd: root });
  return root;
}

const options = {
  repositoryUrl: 'https://github.com/receipt-fixtures/rules',
  licenseSpdx: 'MIT',
  confirmPublicLicenseAndPolicy: true,
};

describe('public research scanner', () => {
  it('exports deterministic candidates with pinned, reviewed source metadata', async () => {
    const root = await repository();
    await mkdir(path.join(root, '.cursor', 'rules'), { recursive: true });
    await writeFile(
      path.join(root, '.cursor', 'rules', 'ignored.mdc'),
      'Always keep ignored local instructions out of research exports.\n',
    );
    const first = await scanRepository(root, options);
    const second = await scanRepository(root, options);
    expect(first).toEqual(second);
    expect(first).toMatchObject({
      schemaVersion: 1,
      source: { repositoryUrl: options.repositoryUrl, licenseSpdx: 'MIT' },
      instructionFileCount: 1,
      candidateCount: 2,
      candidates: [
        { source: { file: 'AGENTS.md', line: 1 }, review: 'pending' },
        { source: { file: 'AGENTS.md', line: 2 }, review: 'pending' },
      ],
    });
    const csv = researchScanToCsv(first);
    expect(csv).toContain('"repositoryUrl","revision","licenseSpdx"');
    expect(csv).toContain('"suggestedCheckType"');
    expect(csv).toContain('"\'=Always document safe outputs for scans."');
  });

  it('fails closed for unconfirmed terms, dirty worktrees, and mismatched repository URLs', async () => {
    const root = await repository();
    await expect(
      scanRepository(root, { ...options, confirmPublicLicenseAndPolicy: false }),
    ).rejects.toThrow('Confirm the repository is public');
    await writeFile(path.join(root, 'uncommitted.txt'), 'local file\n');
    await expect(scanRepository(root, options)).rejects.toThrow('clean checkout');
    execFileSync('git', ['clean', '-f', 'uncommitted.txt'], { cwd: root });
    await expect(
      scanRepository(root, { ...options, repositoryUrl: 'https://github.com/other/repository' }),
    ).rejects.toThrow('must match the checkout origin');
  });

  it('rejects unknown and unavailable license identifiers', async () => {
    const root = await repository();
    for (const licenseSpdx of ['NOASSERTION', 'UNLICENSED', 'bad expression'])
      await expect(scanRepository(root, { ...options, licenseSpdx })).rejects.toThrow(
        'reviewed SPDX license identifier',
      );
  });

  it('fetches only bounded public GitHub metadata and tracked instruction blobs when opted in', async () => {
    const revision = 'a'.repeat(40);
    const treeSha = 'b'.repeat(40);
    const blobSha = 'c'.repeat(40);
    const text = 'Always review fetched repository guidance manually.\n';
    const requests: Array<{ url: string; headers: HeadersInit }> = [];
    vi.stubGlobal(
      'fetch',
      vi.fn(async (input: string | URL | Request, init?: RequestInit) => {
        const url = String(input);
        requests.push({ url, headers: init?.headers ?? {} });
        let body: string | Uint8Array;
        if (url.endsWith('/repos/receipt-fixtures/rules'))
          body = JSON.stringify({
            private: false,
            default_branch: 'main',
            license: { spdx_id: 'MIT' },
          });
        else if (url.endsWith('/commits/main'))
          body = JSON.stringify({ sha: revision, commit: { tree: { sha: treeSha } } });
        else if (url.includes(`/git/trees/${treeSha}?recursive=1`))
          body = JSON.stringify({
            truncated: false,
            tree: [
              {
                path: 'AGENTS.md',
                type: 'blob',
                mode: '100644',
                size: Buffer.byteLength(text),
                sha: blobSha,
              },
            ],
          });
        else if (url.endsWith(`/git/blobs/${blobSha}`)) body = new TextEncoder().encode(text);
        else throw new Error(`Unexpected request: ${url}`);
        return new Response(body, { status: 200 });
      }),
    );
    try {
      const scan = await scanPublicRepository(options);
      expect(scan.source.revision).toBe(revision);
      expect(scan.instructionFileCount).toBe(1);
      expect(scan.candidates[0]?.review).toBe('pending');
      expect(requests).toHaveLength(4);
      expect(requests.map((request) => request.url)).toEqual(
        expect.arrayContaining([
          expect.stringContaining('api.github.com/repos/receipt-fixtures/rules'),
        ]),
      );
      expect(
        requests.every(
          ({ headers }) =>
            !Object.keys(headers).some((key) => key.toLowerCase() === 'authorization'),
        ),
      ).toBe(true);
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it('fails closed when GitHub reports a truncated tree', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async (input: string | URL | Request) => {
        const url = String(input);
        const body = url.endsWith('/repos/receipt-fixtures/rules')
          ? { private: false, default_branch: 'main', license: { spdx_id: 'MIT' } }
          : url.endsWith('/commits/main')
            ? { sha: 'a'.repeat(40), commit: { tree: { sha: 'b'.repeat(40) } } }
            : { truncated: true, tree: [] };
        return new Response(JSON.stringify(body), { status: 200 });
      }),
    );
    try {
      await expect(scanPublicRepository(options)).rejects.toThrow('truncated or malformed');
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it('exports pinned merged pull requests, bounded patches, and evidence-based attribution', async () => {
    const baseSha = 'd'.repeat(40);
    const headSha = 'e'.repeat(40);
    const requests: Array<{ url: string; headers: HeadersInit }> = [];
    vi.stubGlobal(
      'fetch',
      vi.fn(async (input: string | URL | Request, init?: RequestInit) => {
        const url = String(input);
        requests.push({ url, headers: init?.headers ?? {} });
        let body: unknown;
        if (url.endsWith('/repos/receipt-fixtures/rules'))
          body = { private: false, default_branch: 'main', license: { spdx_id: 'MIT' } };
        else if (url.endsWith('/commits/main')) body = { sha: 'f'.repeat(40) };
        else if (url.includes('/pulls?'))
          body = [
            {
              number: 7,
              merged_at: '2026-10-01T12:00:00Z',
              base: { sha: baseSha },
              head: { sha: headSha, ref: 'agent/copilot/small-fix' },
              html_url: 'https://github.com/receipt-fixtures/rules/pull/7',
              user: { type: 'User', login: 'contributor' },
              labels: [{ name: 'receipt-agent:copilot' }],
              body: 'Receipt-Agent: Copilot',
            },
          ];
        else if (url.endsWith('/pulls/7/files?per_page=100'))
          body = [
            {
              filename: '=formula.ts',
              status: 'modified',
              additions: 1,
              deletions: 0,
              patch: '@@ -0,0 +1 @@\n+export const value = 1;\n',
            },
          ];
        else if (url.endsWith(`/commits/${headSha}`))
          body = { commit: { message: 'Fix guidance' } };
        else throw new Error(`Unexpected request: ${url}`);
        return new Response(JSON.stringify(body), { status: 200 });
      }),
    );
    try {
      const history = await scanPublicHistory({ ...options, page: 1, limit: 1 });
      expect(history).toMatchObject({
        page: 1,
        pullRequestCount: 1,
        pullRequests: [
          {
            number: 7,
            baseSha,
            headSha,
            agent: { value: 'copilot', confidence: 'confirmed' },
            files: [
              {
                path: '=formula.ts',
                status: 'modified',
                patch: expect.stringContaining('value = 1'),
              },
            ],
          },
        ],
      });
      expect(requests).toHaveLength(5);
      expect(
        requests.every(
          ({ headers }) =>
            !Object.keys(headers).some((key) => key.toLowerCase() === 'authorization'),
        ),
      ).toBe(true);
      expect(researchHistoryToCsv(history)).toContain('"\'=formula.ts"');
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it('refuses partial pull request file exports when GitHub indicates another page', async () => {
    const headSha = 'e'.repeat(40);
    vi.stubGlobal(
      'fetch',
      vi.fn(async (input: string | URL | Request) => {
        const url = String(input);
        const body = url.endsWith('/repos/receipt-fixtures/rules')
          ? { private: false, default_branch: 'main', license: { spdx_id: 'MIT' } }
          : url.endsWith('/commits/main')
            ? { sha: 'f'.repeat(40) }
            : url.includes('/pulls?')
              ? [
                  {
                    number: 7,
                    merged_at: '2026-10-01T12:00:00Z',
                    base: { sha: 'd'.repeat(40) },
                    head: { sha: headSha, ref: 'main' },
                  },
                ]
              : [];
        const headers = url.endsWith('/pulls/7/files?per_page=100')
          ? { Link: '<https://api.github.com/next>; rel="next"' }
          : {};
        return new Response(JSON.stringify(body), { status: 200, headers });
      }),
    );
    try {
      await expect(scanPublicHistory({ ...options, page: 1, limit: 1 })).rejects.toThrow(
        'refusing an incomplete export',
      );
    } finally {
      vi.unstubAllGlobals();
    }
  });
});
