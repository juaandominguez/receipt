import { execFileSync } from 'node:child_process';
import { mkdir, mkdtemp, realpath, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { URL } from 'node:url';
import { discover, extractCandidates, isSupportedInstructionFile } from '@receipt/extract';
import { resolveAgentFromEvent } from '@receipt/core';
import {
  researchHistorySchema,
  researchScanSchema,
  type ResearchHistory,
  type ResearchScan,
} from '@receipt/schema';

interface RepositoryIdentity {
  url: string;
}

const MAX_GIT_OUTPUT_BYTES = 64 * 1024 * 1024;
const MAX_TREE_ENTRIES = 100_000;
const MAX_TREE_RESPONSE_BYTES = 8 * 1024 * 1024;
const MAX_METADATA_RESPONSE_BYTES = 1024 * 1024;
const MAX_REMOTE_INSTRUCTION_FILES = 50;
const MAX_REMOTE_INSTRUCTION_BYTES = 25 * 1024 * 1024;
const MAX_REMOTE_INSTRUCTION_FILE_BYTES = 1024 * 1024;
const MAX_HISTORY_RESPONSE_BYTES = 25 * 1024 * 1024;
const MAX_HISTORY_REQUEST_BYTES = 8 * 1024 * 1024;
const MAX_HISTORY_PR_COUNT = 10;
const MAX_HISTORY_FILE_COUNT = 100;
const MAX_HISTORY_PATCH_BYTES = 262_144;
const SCANNER_VERSION = '0.1.0';

export interface ScanOptions {
  repositoryUrl: string;
  licenseSpdx: string;
  confirmPublicLicenseAndPolicy: boolean;
}

export interface ScanHistoryOptions extends ScanOptions {
  page: number;
  limit: number;
}

export async function scanRepository(root: string, options: ScanOptions): Promise<ResearchScan> {
  if (!options.confirmPublicLicenseAndPolicy)
    throw new Error(
      'Confirm the repository is public and its license and policies permit this scan.',
    );
  const source = parseRepositoryUrl(options.repositoryUrl);
  validateLicense(options.licenseSpdx);

  const absoluteRoot = await realpath(path.resolve(root));
  const gitRoot = execGit(['rev-parse', '--show-toplevel'], absoluteRoot).trim();
  if (path.resolve(gitRoot) !== absoluteRoot)
    throw new Error('Scan root must be the root of a Git repository.');

  const remote = execGit(['remote', 'get-url', 'origin'], absoluteRoot).trim();
  if (normalizeRemote(remote)?.toLowerCase() !== source.url.toLowerCase())
    throw new Error('Source URL must match the checkout origin URL.');

  const dirty = execGit(['status', '--porcelain=v1', '--untracked-files=all'], absoluteRoot);
  if (dirty.length > 0) throw new Error('Public research scans require a clean checkout.');

  const revision = execGit(['rev-parse', '--verify', 'HEAD'], absoluteRoot).trim();
  if (!/^(?:[a-f0-9]{40}|[a-f0-9]{64})$/i.test(revision))
    throw new Error('Could not determine a full Git revision for the scan.');
  const tracked = listTrackedFiles(absoluteRoot);
  const instructionFiles = (await discover(absoluteRoot)).filter((file) => tracked.has(file));
  const candidates = await extractCandidates(absoluteRoot, instructionFiles);
  return makeResearchScan(
    source.url,
    revision,
    options.licenseSpdx,
    instructionFiles.length,
    candidates,
  );
}

export async function scanPublicRepository(options: ScanOptions): Promise<ResearchScan> {
  if (!options.confirmPublicLicenseAndPolicy)
    throw new Error(
      'Confirm the repository is public and its license and policies permit this scan.',
    );
  const source = parseRepositoryUrl(options.repositoryUrl);
  validateLicense(options.licenseSpdx);
  const [owner, repository] = new URL(source.url).pathname.split('/').filter(Boolean);
  const apiRoot = `https://api.github.com/repos/${encodeURIComponent(owner!)}/${encodeURIComponent(repository!)}`;
  const metadata = (await githubJson(`${apiRoot}`, MAX_METADATA_RESPONSE_BYTES)) as {
    private?: unknown;
    default_branch?: unknown;
    license?: { spdx_id?: unknown } | null;
  };
  if (metadata.private !== false)
    throw new Error('Only public GitHub repositories can be scanned.');
  if (typeof metadata.default_branch !== 'string' || !metadata.default_branch)
    throw new Error('GitHub did not provide a repository default branch.');
  if (
    typeof metadata.license?.spdx_id !== 'string' ||
    metadata.license.spdx_id.toUpperCase() !== options.licenseSpdx.toUpperCase()
  )
    throw new Error('Provided SPDX identifier must match GitHub repository license metadata.');
  const branch = encodeURIComponent(metadata.default_branch);
  const commit = (await githubJson(
    `${apiRoot}/commits/${branch}`,
    MAX_METADATA_RESPONSE_BYTES,
  )) as {
    sha?: unknown;
    commit?: { tree?: { sha?: unknown } };
  };
  if (
    typeof commit.sha !== 'string' ||
    !/^[a-f0-9]{40}$/i.test(commit.sha) ||
    typeof commit.commit?.tree?.sha !== 'string' ||
    !/^[a-f0-9]{40}$/i.test(commit.commit.tree.sha)
  )
    throw new Error('GitHub returned invalid commit or tree metadata.');
  const treeUrl = `${apiRoot}/git/trees/${commit.commit.tree.sha}?recursive=1`;
  const tree = (await githubJson(treeUrl, MAX_TREE_RESPONSE_BYTES)) as {
    truncated?: unknown;
    tree?: Array<{ path?: unknown; type?: unknown; mode?: unknown; size?: unknown; sha?: unknown }>;
  };
  if (tree.truncated !== false || !Array.isArray(tree.tree))
    throw new Error('GitHub tree is truncated or malformed; refusing an incomplete scan.');
  if (tree.tree.length > MAX_TREE_ENTRIES)
    throw new Error(`Remote repository exceeds the ${MAX_TREE_ENTRIES}-entry scan limit.`);
  const files = tree.tree.filter(
    (entry) =>
      entry.type === 'blob' &&
      ['100644', '100755'].includes(String(entry.mode)) &&
      typeof entry.path === 'string' &&
      isSafeRepositoryPath(entry.path) &&
      isSupportedInstructionFile(entry.path),
  );
  if (files.length > MAX_REMOTE_INSTRUCTION_FILES)
    throw new Error(
      `Remote repository exceeds the ${MAX_REMOTE_INSTRUCTION_FILES}-instruction-file scan limit.`,
    );
  const tempRoot = await mkdtemp(path.join(os.tmpdir(), 'receipt-public-scan-'));
  let totalBytes = 0;
  try {
    for (const file of files.sort((a, b) => String(a.path).localeCompare(String(b.path)))) {
      if (
        !Number.isSafeInteger(file.size) ||
        Number(file.size) < 0 ||
        Number(file.size) > MAX_REMOTE_INSTRUCTION_FILE_BYTES
      )
        throw new Error(
          `Remote instruction file exceeds the 1 MiB safety limit: ${String(file.path)}`,
        );
      totalBytes += Number(file.size);
      if (totalBytes > MAX_REMOTE_INSTRUCTION_BYTES)
        throw new Error('Remote instruction files exceed the 25 MiB total extraction limit.');
      if (typeof file.sha !== 'string' || !/^[a-f0-9]{40}$/i.test(file.sha))
        throw new Error(`Remote instruction has an invalid blob ID: ${String(file.path)}`);
      const contents = await githubRaw(`${apiRoot}/git/blobs/${file.sha}`, Number(file.size));
      if (contents.length !== Number(file.size))
        throw new Error(`GitHub returned an unexpected blob size: ${String(file.path)}`);
      const relativePath = String(file.path);
      const target = path.resolve(tempRoot, relativePath);
      if (!target.startsWith(tempRoot + path.sep))
        throw new Error('Remote instruction path escapes its temporary root.');
      await mkdir(path.dirname(target), { recursive: true });
      await writeFile(target, contents, { flag: 'wx', mode: 0o600 });
    }
    const instructionFiles = await discover(tempRoot);
    const candidates = await extractCandidates(tempRoot, instructionFiles);
    return makeResearchScan(
      source.url,
      commit.sha,
      options.licenseSpdx,
      instructionFiles.length,
      candidates,
    );
  } finally {
    await rm(tempRoot, { recursive: true, force: true });
  }
}

export async function scanPublicHistory(options: ScanHistoryOptions): Promise<ResearchHistory> {
  if (!options.confirmPublicLicenseAndPolicy)
    throw new Error(
      'Confirm the repository is public and its license and policies permit this scan.',
    );
  if (!Number.isSafeInteger(options.page) || options.page < 1)
    throw new Error('History page must be a positive integer.');
  if (
    !Number.isSafeInteger(options.limit) ||
    options.limit < 1 ||
    options.limit > MAX_HISTORY_PR_COUNT
  )
    throw new Error(`History limit must be between 1 and ${MAX_HISTORY_PR_COUNT}.`);
  const source = parseRepositoryUrl(options.repositoryUrl);
  validateLicense(options.licenseSpdx);
  const [owner, repository] = new URL(source.url).pathname.split('/').filter(Boolean);
  const apiRoot = `https://api.github.com/repos/${encodeURIComponent(owner!)}/${encodeURIComponent(repository!)}`;
  let totalResponseBytes = 0;
  const json = async (
    url: string,
    responseLimit = MAX_HISTORY_REQUEST_BYTES,
  ): Promise<{ value: unknown; link: string | null }> => {
    const remaining = MAX_HISTORY_RESPONSE_BYTES - totalResponseBytes;
    if (remaining <= 0) throw new Error('History scan exceeded the 25 MiB total response limit.');
    const result = await githubJsonWithHeaders(url, Math.min(responseLimit, remaining));
    totalResponseBytes += result.bytes;
    return { value: result.value, link: result.link };
  };
  const metadata = (await json(apiRoot, MAX_METADATA_RESPONSE_BYTES)).value as {
    private?: unknown;
    default_branch?: unknown;
    license?: { spdx_id?: unknown } | null;
  };
  if (metadata.private !== false)
    throw new Error('Only public GitHub repositories can be scanned.');
  if (typeof metadata.default_branch !== 'string' || !metadata.default_branch)
    throw new Error('GitHub did not provide a repository default branch.');
  if (
    typeof metadata.license?.spdx_id !== 'string' ||
    metadata.license.spdx_id.toUpperCase() !== options.licenseSpdx.toUpperCase()
  )
    throw new Error('Provided SPDX identifier must match GitHub repository license metadata.');
  const branch = encodeURIComponent(metadata.default_branch);
  const commitData = (await json(`${apiRoot}/commits/${branch}`, MAX_METADATA_RESPONSE_BYTES))
    .value as {
    sha?: unknown;
    commit?: { tree?: { sha?: unknown } };
  };
  if (
    typeof commitData.sha !== 'string' ||
    !/^(?:[a-f0-9]{40}|[a-f0-9]{64})$/i.test(commitData.sha)
  )
    throw new Error('GitHub returned invalid default-branch commit metadata.');
  const query = new URLSearchParams({
    state: 'closed',
    base: metadata.default_branch,
    sort: 'updated',
    direction: 'desc',
    per_page: '100',
    page: String(options.page),
  });
  const listed = await json(`${apiRoot}/pulls?${query}`, MAX_HISTORY_REQUEST_BYTES);
  const pulls = listed.value;
  if (!Array.isArray(pulls)) throw new Error('GitHub returned malformed pull request history.');
  const merged = pulls
    .filter(
      (pull): pull is Record<string, unknown> =>
        !!pull && typeof pull === 'object' && typeof pull.merged_at === 'string',
    )
    .slice(0, options.limit);
  const pullRequests: ResearchHistory['pullRequests'] = [];
  for (const pull of merged) {
    const number = pull.number;
    const baseSha = (pull.base as { sha?: unknown } | undefined)?.sha;
    const head = pull.head as { sha?: unknown; ref?: unknown } | undefined;
    const headSha = head?.sha;
    const mergedAt = pull.merged_at;
    if (
      !Number.isSafeInteger(number) ||
      Number(number) < 1 ||
      typeof mergedAt !== 'string' ||
      Number.isNaN(Date.parse(mergedAt)) ||
      !isFullCommitSha(baseSha) ||
      !isFullCommitSha(headSha)
    )
      throw new Error('GitHub returned incomplete or invalid merged pull request metadata.');
    const pullUrl = `${source.url}/pull/${number}`;
    const fileResponse = await json(`${apiRoot}/pulls/${number}/files?per_page=100`);
    if (fileResponse.link?.includes('rel="next"'))
      throw new Error(
        `Pull request #${number} exceeds the 100-file scan limit; refusing an incomplete export.`,
      );
    if (!Array.isArray(fileResponse.value))
      throw new Error(`GitHub returned malformed file metadata for pull request #${number}.`);
    if (fileResponse.value.length > MAX_HISTORY_FILE_COUNT)
      throw new Error(
        `Pull request #${number} exceeds the ${MAX_HISTORY_FILE_COUNT}-file scan limit.`,
      );
    const files: ResearchHistory['pullRequests'][number]['files'] = [];
    for (const item of fileResponse.value) {
      if (!item || typeof item !== 'object')
        throw new Error(`GitHub returned malformed file metadata for pull request #${number}.`);
      const file = item as Record<string, unknown>;
      if (typeof file.filename !== 'string' || !isSafeRepositoryPath(file.filename))
        throw new Error(`Pull request #${number} contains an invalid repository path.`);
      if (!['added', 'removed', 'modified', 'renamed', 'changed'].includes(String(file.status)))
        throw new Error(`Pull request #${number} contains an unsupported file status.`);
      if (
        !Number.isSafeInteger(file.additions) ||
        Number(file.additions) < 0 ||
        !Number.isSafeInteger(file.deletions) ||
        Number(file.deletions) < 0
      )
        throw new Error(`Pull request #${number} contains invalid change counts.`);
      const patch =
        typeof file.patch === 'string' && Buffer.byteLength(file.patch) <= MAX_HISTORY_PATCH_BYTES
          ? file.patch
          : null;
      files.push({
        path: file.filename,
        status: file.status as ResearchHistory['pullRequests'][number]['files'][number]['status'],
        additions: Number(file.additions),
        deletions: Number(file.deletions),
        patch,
      });
    }
    const headCommit = (await json(`${apiRoot}/commits/${headSha}`, MAX_METADATA_RESPONSE_BYTES))
      .value as {
      commit?: { message?: unknown };
    };
    const event = {
      repository: { full_name: `${owner}/${repository}` },
      pull_request: {
        number,
        html_url: pullUrl,
        body: typeof pull.body === 'string' ? pull.body : '',
        user: pull.user,
        labels: pull.labels,
        base: { sha: baseSha },
        head: { sha: headSha, ref: typeof head?.ref === 'string' ? head.ref : '' },
      },
    };
    const agent = resolveAgentFromEvent(
      event,
      typeof headCommit.commit?.message === 'string' ? headCommit.commit.message : '',
    );
    pullRequests.push({
      number: Number(number),
      url: pullUrl,
      mergedAt: new Date(mergedAt).toISOString(),
      baseSha,
      headSha,
      agent,
      files,
    });
  }
  return researchHistorySchema.parse({
    schemaVersion: 1,
    scannerVersion: SCANNER_VERSION,
    generatedAt: new Date().toISOString(),
    page: options.page,
    source: {
      repositoryUrl: source.url,
      revision: commitData.sha,
      licenseSpdx: options.licenseSpdx,
      attributionUrl: source.url,
    },
    pullRequestCount: pullRequests.length,
    pullRequests,
  });
}

async function boundedBody(response: Response, limit: number): Promise<Buffer> {
  const declared = Number(response.headers.get('content-length'));
  if (Number.isFinite(declared) && declared > limit)
    throw new Error('GitHub response exceeds the configured safety limit.');
  if (!response.body) return Buffer.alloc(0);
  const reader = response.body.getReader();
  const chunks: Uint8Array[] = [];
  let size = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.byteLength;
    if (size > limit) {
      await reader.cancel();
      throw new Error('GitHub response exceeds the configured safety limit.');
    }
    chunks.push(value);
  }
  return Buffer.concat(
    chunks.map((chunk) => Buffer.from(chunk)),
    size,
  );
}

async function githubRequest(
  url: string,
  limit: number,
  accept: string,
): Promise<{ body: Buffer; headers: Headers }> {
  const response = await fetch(url, {
    headers: {
      Accept: accept,
      'X-GitHub-Api-Version': '2022-11-28',
      'User-Agent': 'Receipt-research-scanner',
    },
    redirect: 'error',
    signal: AbortSignal.timeout(20_000),
  });
  if (response.url && new URL(response.url).origin !== 'https://api.github.com')
    throw new Error('GitHub API response came from an unexpected origin.');
  if (!response.ok) throw new Error(`GitHub API request failed with HTTP ${response.status}.`);
  return { body: await boundedBody(response, limit), headers: response.headers };
}

async function githubJson(url: string, limit: number): Promise<unknown> {
  return (await githubJsonWithHeaders(url, limit)).value;
}

async function githubJsonWithHeaders(
  url: string,
  limit: number,
): Promise<{ value: unknown; link: string | null; bytes: number }> {
  const response = await githubRequest(url, limit, 'application/vnd.github+json');
  try {
    return {
      value: JSON.parse(response.body.toString('utf8')) as unknown,
      link: response.headers.get('link'),
      bytes: response.body.length,
    };
  } catch (error) {
    throw new Error('GitHub returned malformed JSON.', { cause: error });
  }
}

async function githubRaw(url: string, size: number): Promise<Buffer> {
  return (await githubRequest(url, size, 'application/vnd.github.raw+json')).body;
}

function isFullCommitSha(value: unknown): value is string {
  return typeof value === 'string' && /^(?:[a-f0-9]{40}|[a-f0-9]{64})$/i.test(value);
}

function isSafeRepositoryPath(value: string): boolean {
  return (
    value.length > 0 &&
    value.length <= 4096 &&
    !value.startsWith('/') &&
    !value.includes('\\') &&
    !value.includes('\0') &&
    !value.split('/').some((segment) => segment === '' || segment === '.' || segment === '..')
  );
}

function makeResearchScan(
  repositoryUrl: string,
  revision: string,
  licenseSpdx: string,
  instructionFileCount: number,
  candidates: Awaited<ReturnType<typeof extractCandidates>>,
): ResearchScan {
  return researchScanSchema.parse({
    schemaVersion: 1,
    scannerVersion: SCANNER_VERSION,
    source: {
      repositoryUrl,
      revision,
      licenseSpdx,
      attributionUrl: repositoryUrl,
    },
    instructionFileCount,
    candidateCount: candidates.length,
    candidates,
  });
}

function validateLicense(licenseSpdx: string): void {
  if (
    typeof licenseSpdx !== 'string' ||
    !/^[A-Za-z0-9.+-]{1,64}$/.test(licenseSpdx) ||
    ['NOASSERTION', 'UNLICENSED'].includes(licenseSpdx.toUpperCase())
  )
    throw new Error('Provide one reviewed SPDX license identifier, not NOASSERTION or UNLICENSED.');
}

export function researchScanToCsv(scan: ResearchScan): string {
  const header = [
    'recordType',
    'repositoryUrl',
    'revision',
    'licenseSpdx',
    'attributionUrl',
    'instructionFileCount',
    'candidateCount',
    'candidateId',
    'sourceFile',
    'sourceLine',
    'suggestedCheckType',
    'text',
    'review',
  ];
  const candidates = scan.candidates.length ? scan.candidates : [null];
  const rows = candidates.map((candidate) => [
    candidate ? 'candidate' : 'scan',
    scan.source.repositoryUrl,
    scan.source.revision,
    scan.source.licenseSpdx,
    scan.source.attributionUrl,
    scan.instructionFileCount,
    scan.candidateCount,
    candidate?.id ?? '',
    candidate?.source.file ?? '',
    candidate?.source.line ?? '',
    candidate?.suggestedCheckType ?? '',
    candidate?.text ?? '',
    candidate?.review ?? '',
  ]);
  return [header, ...rows].map((row) => row.map(escapeCsvCell).join(',')).join('\n') + '\n';
}

export function researchHistoryToCsv(scan: ResearchHistory): string {
  const header = [
    'recordType',
    'repositoryUrl',
    'revision',
    'licenseSpdx',
    'attributionUrl',
    'generatedAt',
    'page',
    'pullRequestNumber',
    'pullRequestUrl',
    'mergedAt',
    'baseSha',
    'headSha',
    'agent',
    'agentConfidence',
    'agentEvidence',
    'file',
    'status',
    'additions',
    'deletions',
    'patch',
  ];
  const rows: Array<Array<string | number>> = [];
  for (const pull of scan.pullRequests) {
    const files = pull.files.length ? pull.files : [null];
    for (const file of files) {
      rows.push([
        file ? 'change' : 'pull-request',
        scan.source.repositoryUrl,
        scan.source.revision,
        scan.source.licenseSpdx,
        scan.source.attributionUrl,
        scan.generatedAt,
        scan.page,
        pull.number,
        pull.url,
        pull.mergedAt,
        pull.baseSha,
        pull.headSha,
        pull.agent.value,
        pull.agent.confidence,
        pull.agent.evidence.join('; '),
        file?.path ?? '',
        file?.status ?? '',
        file?.additions ?? '',
        file?.deletions ?? '',
        file?.patch ?? '',
      ]);
    }
  }
  if (!rows.length)
    rows.push([
      'scan',
      scan.source.repositoryUrl,
      scan.source.revision,
      scan.source.licenseSpdx,
      scan.source.attributionUrl,
      scan.generatedAt,
      scan.page,
      '',
      '',
      '',
      '',
      '',
      '',
      '',
      '',
      '',
      '',
      '',
      '',
      '',
    ]);
  return [header, ...rows].map((row) => row.map(escapeCsvCell).join(',')).join('\n') + '\n';
}

function escapeCsvCell(input: string | number): string {
  let value = String(input);
  if (/^[\t\r\n ]*[=+\-@]/.test(value)) value = `'${value}`;
  return `"${value.replaceAll('"', '""')}"`;
}

function parseRepositoryUrl(value: string): RepositoryIdentity {
  let url: URL;
  try {
    url = new URL(value);
  } catch {
    throw new Error('Source URL must be a canonical HTTPS GitHub repository URL.');
  }
  const segments = url.pathname.split('/').filter(Boolean);
  if (
    url.protocol !== 'https:' ||
    url.hostname !== 'github.com' ||
    url.username ||
    url.password ||
    url.search ||
    url.hash ||
    segments.length !== 2 ||
    !segments.every((segment) => /^[A-Za-z0-9_.-]+$/.test(segment))
  )
    throw new Error('Source URL must be a canonical HTTPS GitHub repository URL.');
  const [owner, name] = segments;
  const canonicalName = name!.replace(/\.git$/i, '');
  const canonicalUrl = `https://github.com/${owner}/${canonicalName}`;
  return { url: canonicalUrl };
}

function normalizeRemote(remote: string): string | null {
  let ownerAndName: string | null;
  const scp = /^git@github\.com:([A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+?)(?:\.git)?$/i.exec(remote);
  if (scp) ownerAndName = scp[1] ?? null;
  else {
    try {
      const url = new URL(remote);
      if (
        !['https:', 'ssh:'].includes(url.protocol) ||
        url.hostname.toLowerCase() !== 'github.com' ||
        (url.protocol === 'https:' && url.username) ||
        url.password ||
        (url.protocol === 'ssh:' && url.username && url.username !== 'git')
      )
        return null;
      const segments = url.pathname.split('/').filter(Boolean);
      if (segments.length !== 2 || url.search || url.hash) return null;
      ownerAndName = `${segments[0]}/${segments[1]!.replace(/\.git$/i, '')}`;
    } catch {
      return null;
    }
  }
  return ownerAndName ? `https://github.com/${ownerAndName}` : null;
}

function execGit(args: string[], cwd: string): string {
  try {
    return execFileSync('git', args, {
      cwd,
      encoding: 'utf8',
      maxBuffer: MAX_GIT_OUTPUT_BYTES,
      stdio: ['ignore', 'pipe', 'pipe'],
    });
  } catch (error) {
    const cause = error as NodeJS.ErrnoException & { stderr?: Buffer | string };
    const message =
      cause.code === 'ENOENT'
        ? 'Git is required for public repository scans.'
        : 'Git repository metadata could not be read.';
    throw new Error(message, { cause: error });
  }
}

function listTrackedFiles(root: string): Set<string> {
  let output: Buffer;
  try {
    output = execFileSync('git', ['ls-files', '-z'], {
      cwd: root,
      encoding: 'buffer',
      maxBuffer: MAX_GIT_OUTPUT_BYTES,
      stdio: ['ignore', 'pipe', 'pipe'],
    }) as Buffer;
  } catch (error) {
    throw new Error('Tracked file list could not be read.', { cause: error });
  }
  const decoder = new TextDecoder('utf-8', { fatal: true });
  try {
    return new Set(
      output
        .toString('binary')
        .split('\0')
        .filter(Boolean)
        .map((file) => decoder.decode(Buffer.from(file, 'binary')).split(path.sep).join('/')),
    );
  } catch (error) {
    throw new Error('Repository contains a tracked filename that is not valid UTF-8.', {
      cause: error,
    });
  }
}
