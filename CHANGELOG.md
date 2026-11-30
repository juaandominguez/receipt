# Changelog

This file records changes intended for future Receipt releases. Entries under **Unreleased** describe the private prototype; they are not a public release announcement.

## Unreleased — private prototype

### Added

- A TypeScript and pnpm workspace for shared contracts, deterministic checks, rule extraction, research scanning, and the local CLI.
- CLI workflows to initialize a repository, discover instruction files, draft candidate rules, validate human-approved rules, and emit JSON and SARIF receipts.
- A composite GitHub Action with warn/fail gates, optional counts-only pull request comments, and opt-in short-lived report artifacts.
- Bounded JavaScript/TypeScript structural checks for exact forbidden imports and call expressions.
- Reproducible research exports, synthetic benchmark smoke cases, a benchmark runner, and blinded reviewer packet tooling.
- Node.js 22/24 CI, full-workspace dependency auditing, dependency-review workflow configuration, and a signed-artifact release workflow scaffold. GitHub does not currently register dependency review for this private repository, so hosted dependency-review checks remain unverified.
- Aggregate test coverage floors for statements, branches, functions, and lines.
- Operator, contributor, security, architecture, validation, and release documentation.

### Security

- Constrained pull request comment pagination to the configured GitHub API origin and exact issue-comment endpoint, with a page limit.
- Kept verification local and network-free by default; network access is limited to explicitly requested public-repository scan commands.

### Validation status

- The 87-item extraction usefulness sample met its exploratory 70% threshold (62 sensible, 8 borderline, 17 not-sensible).
- A double-reviewed 200-case Next.js `diff-regex` benchmark met the plan's numeric false-positive-rate criterion at 0.50%. It contained only one positive case, so its 50% precision and 100% recall are not reliable broad accuracy estimates; it does not validate the structural checks, and the dataset and report remain private.
- This prototype has no public release authorization. Its package version is internal metadata, not a published release.
