# Reading a Receipt

A receipt describes one repository state. It includes the repository identity, current commit when available, generation timestamp, optional pull request identity, agent attribution, counts, gate mode, and one finding per approved rule. A GitHub Action pull request receipt contains the PR number and URL plus base and head commit SHAs; a local run without validated PR event data stores `pullRequest: null`.

## Result states

| State            | Meaning                                                                              |
| ---------------- | ------------------------------------------------------------------------------------ |
| `pass`           | The deterministic check ran and found no violation.                                  |
| `fail`           | The check ran and found evidence that violates the rule.                             |
| `not-applicable` | No changed file or path fell within the check's declared scope.                      |
| `cannot-verify`  | Receipt could not complete the check or exceeded a safety limit. This is not a pass. |

Each finding includes its rule ID, source reference, severity, state, explanation, confidence, and evidence. Evidence paths are repository-relative. Text excerpts are capped before they are written to a receipt.

## Gate behavior

`warn` is the default and exits successfully even when findings fail; scripts can still read the receipt. `fail` exits with status 1 for error-severity `fail` or `cannot-verify` findings. CLI/config/Git setup errors exit with status 2 and do not create a verification receipt.

`receipt.json` contains the complete result set. `receipt.sarif` contains `fail` and `cannot-verify` findings for code-scanning consumers, with rule sources in related locations. Local runs remain `unknown` unless supplied a GitHub event file with `--github-event` and optional commit messages with `--commit-messages`. The Action reads recognized bot-author and co-author names, a repository `receipt-agent:` label, an `agent/<name>` branch prefix, and a structured `Receipt-Agent: <name>` pull request note. `receipt.yaml` can also map source-scoped literal substrings to custom agent names with `agentPatterns`; patterns are case-insensitive and never evaluated as regular expressions. A label plus a matching independent signal is `confirmed`; a single signal is `probable`; conflicting signals remain `unknown` with evidence recorded. These signals describe repository metadata and do not prove which model or person authored code.

Custom patterns apply to `bot-login`, `co-author`, `branch`, or `label` sources. A structured `Receipt-Agent:` note already accepts any validated agent slug, so it does not need a custom pattern.

```yaml
version: 1
agentPatterns:
  - agent: internal-copilot
    source: bot-login
    pattern: company-agent[bot]
  - agent: local-codex
    source: branch
    pattern: agent/codex/
```

Each pattern is a case-insensitive literal substring match. If configured metadata points to different agents, the receipt records `unknown` and retains the evidence instead of choosing one.
