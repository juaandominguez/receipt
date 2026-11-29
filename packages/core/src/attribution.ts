import type { Agent, AgentPattern, PullRequest } from '@receipt/schema';

type PullRequestEvent = {
  repository?: { full_name?: string | null } | null;
  pull_request?: {
    number?: number | null;
    html_url?: string | null;
    base?: { sha?: string | null } | null;
    head?: { sha?: string | null; ref?: string | null } | null;
    user?: { type?: string | null; login?: string | null } | null;
    body?: string | null;
    labels?: Array<{ name?: string | null }>;
  };
};

type Signal = { value: string; evidence: string; kind: 'label' | 'self-reported' };

export function resolveAgentFromEvent(
  input: unknown,
  commitMessages = '',
  agentPatterns: AgentPattern[] = [],
): Agent {
  if (!input || typeof input !== 'object') return unknown();
  const pull = (input as PullRequestEvent).pull_request;
  if (!pull) return unknown();

  const signals: Signal[] = [];
  for (const label of Array.isArray(pull.labels) ? pull.labels : []) {
    const name = typeof label?.name === 'string' ? label.name.trim() : '';
    const match = name.match(/^receipt-agent[:/]([a-z0-9][a-z0-9._-]{0,63})$/i);
    if (match?.[1])
      signals.push({
        value: match[1].toLowerCase(),
        evidence: `pull request label: receipt-agent:${match[1].toLowerCase()}`,
        kind: 'label',
      });
    addConfiguredSignals(signals, name, 'label', agentPatterns, 'label');
  }

  const branch = typeof pull.head?.ref === 'string' ? pull.head.ref : '';
  const branchMatch = branch.match(/^agent\/([a-z0-9][a-z0-9._-]{0,63})(?:\/|$)/i);
  if (branchMatch?.[1])
    signals.push({
      value: branchMatch[1].toLowerCase(),
      evidence: `pull request branch prefix: agent/${branchMatch[1].toLowerCase()}`,
      kind: 'self-reported',
    });
  addConfiguredSignals(signals, branch, 'branch', agentPatterns, 'branch');

  const body = typeof pull.body === 'string' ? pull.body : '';
  const noteMatch = body.match(/^\s*Receipt-Agent\s*:\s*([a-z0-9][a-z0-9._-]{0,63})\s*$/im);
  if (noteMatch?.[1])
    signals.push({
      value: noteMatch[1].toLowerCase(),
      evidence: `pull request note: Receipt-Agent: ${noteMatch[1].toLowerCase()}`,
      kind: 'self-reported',
    });
  const author = pull.user;
  if (author?.type === 'Bot' && typeof author.login === 'string') {
    const botAgent = recognizedAgent(author.login);
    if (botAgent)
      signals.push({
        value: botAgent,
        evidence: `pull request author bot: ${botAgent}`,
        kind: 'self-reported',
      });
    addConfiguredSignals(signals, author.login, 'bot-login', agentPatterns, 'bot login');
  }

  for (const match of commitMessages.matchAll(/^Co-authored-by:\s*([^\n<]+)\s*<([^>]+)>\s*$/gim)) {
    const coauthor = match[1]?.trim() ?? '';
    const agent = recognizedAgent(coauthor);
    if (agent)
      signals.push({
        value: agent,
        evidence: `commit co-author: ${agent}`,
        kind: 'self-reported',
      });
    addConfiguredSignals(
      signals,
      `${coauthor} <${match[2]}>`,
      'co-author',
      agentPatterns,
      'commit co-author',
    );
  }

  const candidates = new Set(signals.map((signal) => signal.value));
  if (candidates.size > 1)
    return {
      value: 'unknown',
      confidence: 'unknown',
      evidence: signals.map((signal) => signal.evidence),
    };
  const value = candidates.values().next().value as string | undefined;
  if (!value) return unknown();

  const evidence = [...new Set(signals.map((signal) => signal.evidence))];
  const hasLabel = signals.some((signal) => signal.kind === 'label');
  const hasCorroboration = signals.some((signal) => signal.kind === 'self-reported');
  return {
    value,
    confidence: hasLabel && hasCorroboration ? 'confirmed' : 'probable',
    evidence,
  };
}

export function resolvePullRequestFromEvent(input: unknown): PullRequest | null {
  if (!input || typeof input !== 'object') return null;
  const pull = (input as PullRequestEvent).pull_request;
  if (!pull || !Number.isSafeInteger(pull.number) || Number(pull.number) < 1) return null;
  const url = typeof pull.html_url === 'string' ? parseGitHubPullRequestUrl(pull.html_url) : null;
  const baseSha = pull.base?.sha;
  const headSha = pull.head?.sha;
  if (!url || !isFullSha(baseSha) || !isFullSha(headSha)) return null;
  return { number: pull.number!, url, baseSha, headSha };
}

export function resolveRepositoryFromEvent(input: unknown, fallback: string): string {
  if (!input || typeof input !== 'object') return fallback;
  const repository = (input as PullRequestEvent).repository?.full_name;
  return typeof repository === 'string' && /^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/.test(repository)
    ? repository
    : fallback;
}

function parseGitHubPullRequestUrl(value: string): string | null {
  try {
    const url = new URL(value);
    if (
      url.protocol !== 'https:' ||
      url.hostname !== 'github.com' ||
      url.username ||
      url.password ||
      url.search ||
      url.hash ||
      !/^\/[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+\/pull\/[1-9]\d*\/?$/.test(url.pathname)
    )
      return null;
    return url.toString().replace(/\/$/, '');
  } catch {
    return null;
  }
}

function isFullSha(value: unknown): value is string {
  return typeof value === 'string' && /^(?:[a-f0-9]{40}|[a-f0-9]{64})$/i.test(value);
}

function recognizedAgent(value: string): string | undefined {
  const normalized = value.toLowerCase();
  const names = [
    'copilot',
    'codex',
    'claude-code',
    'claude',
    'cursor',
    'windsurf',
    'gemini',
    'devin',
  ];
  return names.find((name) => new RegExp(name.replace('-', '[\\s-]'), 'u').test(normalized));
}

function addConfiguredSignals(
  signals: Signal[],
  value: string,
  source: AgentPattern['source'],
  patterns: AgentPattern[],
  evidenceSource: string,
): void {
  const normalized = value.toLowerCase();
  for (const pattern of patterns) {
    if (pattern.source === source && normalized.includes(pattern.pattern.toLowerCase()))
      signals.push({
        value: pattern.agent,
        evidence: `configured ${evidenceSource} pattern: ${pattern.agent}`,
        kind: source === 'label' ? 'label' : 'self-reported',
      });
  }
}

function unknown(): Agent {
  return { value: 'unknown', confidence: 'unknown', evidence: [] };
}
