# Contributing to Receipt

Receipt is a public open-source prototype under Apache-2.0. It has no stable package release, production-readiness claim, or support SLA. Issues and pull requests are welcome; changes are reviewed through the protected `main` branch.

## Development setup

- Node.js 22.13 or newer
- pnpm 11.25.0 (the workspace pins this version)
- Git

```sh
pnpm install --frozen-lockfile
pnpm check
```

`pnpm check` runs formatting checks, ESLint, Action metadata and shell validation, offline Action and synthetic benchmark smoke runs, builds, TypeScript checks, and the Vitest suite. Vitest enforces aggregate minimum coverage of 87% statements, 80% branches, 95% functions, and 89% lines for the schema, core, extraction, and scanner sources listed in `vitest.config.ts`. CLI behavior and isolated worker behavior are exercised through integration tests but are not included in V8 coverage. The Git integration tests create isolated temporary repositories and do not access remote repositories.

CI runs the full check on Node.js 22 and 24 on Linux and macOS. A local run verifies the current host; only hosted CI results verify the other matrix environments. The protected `main` branch accepts changes through pull requests and requires all five up-to-date GitHub Actions checks: Linux and macOS quality gates on Node.js 22 and 24, plus the Windows PowerShell installer check. Force pushes and branch deletion are disabled, conversations must be resolved, and a separate human approval is not currently required.

CI and release workflows also run `pnpm security:audit` against the full workspace dependency graph, including development dependencies. This separate step uses the package registry advisory service and is not included in `pnpm check`, which remains usable without network access. GitHub Dependency Review runs on public pull requests and checks dependency changes for high-severity vulnerabilities. The full-workspace audit remains active in CI.

## Change expectations

- Add or update regression tests for behavior changes.
- Preserve deterministic output and the four result states.
- Treat repository files and configuration as untrusted input.
- Keep code local by default; do not add telemetry or network access without a reviewed product decision.
- Explain the user-visible behavior and security implications in the pull request.

## Update cadence and support

Receipt has no scheduled release cadence, supported-version window, external issue-response commitment, or support SLA. Do not promise updates or support. Security reports can be submitted privately through GitHub; see `SECURITY.md` for the current reporting path and response limits.

## License and public contribution status

The public project includes an Apache-2.0 `LICENSE` file and matching package metadata. Contributions are licensed under the repository's Apache-2.0 terms. There is no published stable release or external support commitment yet.
