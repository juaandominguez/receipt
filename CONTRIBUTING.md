# Contributing to Receipt

Receipt is being developed as a private prototype while its validation and launch gates are unresolved. Do not publish packages, promise support, contact prospective customers on behalf of the project, or enable external distribution without authorization from the project owner.

## Development setup

- Node.js 22.13 or newer
- pnpm 11.25.0 (the workspace pins this version)
- Git

```sh
pnpm install --frozen-lockfile
pnpm check
```

`pnpm check` runs formatting checks, ESLint, Action metadata and shell validation, offline Action and synthetic benchmark smoke runs, builds, TypeScript checks, and the Vitest suite. Vitest enforces aggregate minimum coverage of 87% statements, 80% branches, 95% functions, and 89% lines for the schema, core, extraction, and scanner sources listed in `vitest.config.ts`. CLI behavior and isolated worker behavior are exercised through integration tests but are not included in V8 coverage. The Git integration tests create isolated temporary repositories and do not access remote repositories.

CI runs the full check on Node.js 22 and 24 on Linux and macOS. A local run verifies the current host; only hosted CI results verify the other matrix environments. The protected `main` branch accepts changes through pull requests and requires all five up-to-date GitHub Actions checks: Linux and macOS quality gates on Node.js 22 and 24, plus the Windows PowerShell installer check. Force pushes and branch deletion are disabled, conversations must be resolved, and no separate approval is required for this owner-operated private repository.

CI and release workflows also run `pnpm security:audit` against the full workspace dependency graph, including development dependencies. This separate step uses the package registry advisory service and is not included in `pnpm check`, which remains usable without network access. GitHub Dependency Review is unavailable for this private, personal-account repository, so its workflow skips private pull requests and runs after public launch (or when hosted in an eligible organization with GitHub Code Security). The full-workspace audit remains active in CI.

## Change expectations

- Add or update regression tests for behavior changes.
- Preserve deterministic output and the four result states.
- Treat repository files and configuration as untrusted input.
- Keep code local by default; do not add telemetry or network access without a reviewed product decision.
- Explain the user-visible behavior and security implications in the pull request.

## Update cadence and support

While Receipt is private, there is no scheduled release cadence, supported-version window, external issue-response commitment, or support SLA. Do not promise updates or support. Before any external availability, the owner must publish the supported-version policy, update cadence, issue triage expectations, and support contact. Security response ownership and timing are separate launch gates in `SECURITY.md`.

## License and public contribution status

The private project currently includes an Apache-2.0 `LICENSE` file and matching package metadata. This records the selected license; it does not authorize a public launch or external contribution intake. Keep the repository private until the owner completes license/name and employment/IP review and explicitly authorizes publication.
