# Security Policy

Receipt parses repository instructions, rule files, Git metadata, and changed file content. It does not execute repository code. Verification commands make no network calls and Receipt sends no telemetry. The research scanner's `--fetch` and `scan-history` modes are explicit opt-ins that access only bounded, unauthenticated public GitHub API endpoints; history exports can contain public PR patch text. See `docs/research-scanner.md`.

## Reporting a vulnerability

Do not publish sensitive vulnerability details in a public issue. GitHub's private vulnerability reporting form is available for public repositories; see [GitHub's configuration guide](https://docs.github.com/en/code-security/how-tos/report-and-fix-vulnerabilities/configure-vulnerability-reporting/configure-for-a-repository). Receipt is private and has no external security-reporting endpoint configured. Before inviting external users, the owner must establish a private contact route; enable GitHub's reporting form when the repository becomes public and before announcing a release.

## Current support status

There is no public release, supported-version policy, external issue-response commitment, or support SLA. Before public release, define supported versions, update cadence, issue triage, a security response owner, severity handling, and response timelines. Before accepting customer data, also complete the incident-response controls in `RELEASING.md`.

## Security expectations for changes

- Use least-privilege GitHub token permissions.
- Pin third-party Actions to immutable commit SHAs.
- Do not execute pull-request code in privileged workflows.
- Keep source code and repository names out of telemetry; telemetry remains disabled.
- Treat inability to inspect a changed file as `cannot-verify`.
