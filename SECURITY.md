# Security Policy

Receipt parses repository instructions, rule files, Git metadata, and changed file content. It does not execute repository code. Verification commands make no network calls and Receipt sends no telemetry. The research scanner's `--fetch` and `scan-history` modes are explicit opt-ins that access only bounded, unauthenticated public GitHub API endpoints; history exports can contain public PR patch text. See `docs/research-scanner.md`.

## Reporting a vulnerability

Do not publish sensitive vulnerability details in a public issue. Once the repository is published, use GitHub's private vulnerability reporting feature if enabled, or the maintainers' private contact method listed in that repository. This private workspace has no external security-reporting endpoint configured.

## Current support status

There is no public release or support SLA yet. Before a public release, the owner must configure private reporting, define supported versions, assign security response ownership, and document a response timeline.

## Security expectations for changes

- Use least-privilege GitHub token permissions.
- Pin third-party Actions to immutable commit SHAs.
- Do not execute pull-request code in privileged workflows.
- Keep source code and repository names out of telemetry; telemetry remains disabled.
- Treat inability to inspect a changed file as `cannot-verify`.
