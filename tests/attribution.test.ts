import { describe, expect, it } from 'vitest';
import {
  resolveAgentFromEvent,
  resolvePullRequestFromEvent,
  resolveRepositoryFromEvent,
} from '@receipt/core';

describe('agent attribution evidence', () => {
  it('extracts validated repository and pull request identity from GitHub events', () => {
    const sha = 'a'.repeat(40);
    const event = {
      repository: { full_name: 'acme/widget' },
      pull_request: {
        number: 42,
        html_url: 'https://github.com/acme/widget/pull/42',
        base: { sha },
        head: { sha: 'b'.repeat(40) },
      },
    };
    expect(resolveRepositoryFromEvent(event, 'fallback')).toBe('acme/widget');
    expect(resolvePullRequestFromEvent(event)).toEqual({
      number: 42,
      url: event.pull_request.html_url,
      baseSha: sha,
      headSha: 'b'.repeat(40),
    });
    expect(resolvePullRequestFromEvent({ pull_request: { number: 42 } })).toBeNull();
    expect(
      resolveRepositoryFromEvent({ repository: { full_name: 'acme/../secret' } }, 'local'),
    ).toBe('local');
  });

  it('keeps missing or unrelated metadata unknown', () => {
    expect(resolveAgentFromEvent(null)).toEqual({
      value: 'unknown',
      confidence: 'unknown',
      evidence: [],
    });
    expect(
      resolveAgentFromEvent({
        pull_request: {
          labels: [{ name: 'automation' }],
          head: { ref: 'feature/agent-cleanup' },
          body: 'Generated with Codex',
        },
      }).confidence,
    ).toBe('unknown');
  });

  it('treats a repository label as probable and corroborated metadata as confirmed', () => {
    const event = {
      pull_request: {
        labels: [{ name: 'receipt-agent:Copilot' }],
        head: { ref: 'agent/copilot/fix-tests' },
      },
    };
    expect(
      resolveAgentFromEvent({ pull_request: { labels: event.pull_request.labels } }),
    ).toMatchObject({
      value: 'copilot',
      confidence: 'probable',
      evidence: ['pull request label: receipt-agent:copilot'],
    });
    expect(resolveAgentFromEvent(event)).toMatchObject({
      value: 'copilot',
      confidence: 'confirmed',
      evidence: expect.arrayContaining([
        'pull request label: receipt-agent:copilot',
        'pull request branch prefix: agent/copilot',
      ]),
    });
  });

  it('marks author notes as probable and conflicting evidence unknown', () => {
    expect(
      resolveAgentFromEvent({
        pull_request: { body: 'Context\nReceipt-Agent: Claude-Code\nMore detail' },
      }),
    ).toMatchObject({
      value: 'claude-code',
      confidence: 'probable',
      evidence: ['pull request note: Receipt-Agent: claude-code'],
    });
    expect(
      resolveAgentFromEvent({
        pull_request: {
          labels: [{ name: 'receipt-agent:copilot' }],
          head: { ref: 'agent/codex/task' },
        },
      }),
    ).toMatchObject({
      value: 'unknown',
      confidence: 'unknown',
      evidence: expect.arrayContaining([
        'pull request label: receipt-agent:copilot',
        'pull request branch prefix: agent/codex',
      ]),
    });
  });

  it('records recognized bot authors and co-authors as probable evidence', () => {
    expect(
      resolveAgentFromEvent({
        pull_request: { user: { type: 'Bot', login: 'copilot-swe-agent[bot]' } },
      }),
    ).toMatchObject({
      value: 'copilot',
      confidence: 'probable',
      evidence: ['pull request author bot: copilot'],
    });
    expect(
      resolveAgentFromEvent(
        { pull_request: {} },
        'Improve tests\n\nCo-authored-by: Claude Code <claude@users.noreply.example>\n',
      ),
    ).toMatchObject({
      value: 'claude-code',
      confidence: 'probable',
      evidence: ['commit co-author: claude-code'],
    });
  });

  it('uses configured literal patterns for each supported metadata source', () => {
    const agentPatterns = [
      { agent: 'tabby', source: 'label', pattern: 'tabby' },
      { agent: 'tabby', source: 'branch', pattern: 'tabby/' },
      { agent: 'tabby', source: 'bot-login', pattern: 'tabby-bot' },
      { agent: 'tabby', source: 'co-author', pattern: 'tabby@example.test' },
    ] as const;
    const result = resolveAgentFromEvent(
      {
        pull_request: {
          labels: [{ name: 'automation-tabby' }],
          head: { ref: 'feature/tabby/fix' },
          body: 'Receipt-Agent: Tabby',
          user: { type: 'Bot', login: 'tabby-bot[bot]' },
        },
      },
      'Co-authored-by: Tabby <tabby@example.test>',
      [...agentPatterns],
    );

    expect(result).toMatchObject({ value: 'tabby', confidence: 'confirmed' });
    expect(result.evidence).toHaveLength(5);
  });
});
