# Security Policy

Receipt parses repository instructions, rule files, Git metadata, and changed file content. It does not execute repository code. Verification commands make no network calls and Receipt sends no telemetry. The research scanner's `--fetch` and `scan-history` modes are explicit opt-ins that access only bounded, unauthenticated public GitHub API endpoints; history exports can contain public PR patch text. See `docs/research-scanner.md`.

## Reporting a vulnerability

Do not publish sensitive vulnerability details in a public issue. Private vulnerability reporting is enabled for this repository. Open the repository's **Security** tab and select **Report a vulnerability** to send a confidential report through GitHub. See [GitHub's configuration guide](https://docs.github.com/en/code-security/how-tos/report-and-fix-vulnerabilities/configure-vulnerability-reporting/configure-for-a-repository).

## Current support status

Receipt is an early prototype with no stable release, supported-version policy, guaranteed response time, or support SLA. Reports are reviewed by the repository owner as capacity allows. Before accepting customer data, complete the incident-response controls in `RELEASING.md`.

## Security expectations for changes

- Use least-privilege GitHub token permissions.
- Pin third-party Actions to immutable commit SHAs.
- Do not execute pull-request code in privileged workflows.
- Keep source code and repository names out of telemetry; telemetry remains disabled.
- Treat inability to inspect a changed file as `cannot-verify`.
