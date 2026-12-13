# Receipt

Receipt checks whether local code changes follow engineering rules that a human has explicitly approved. Its verification commands work locally without network access; the research scanner uses the network only when explicitly invoked with `scan --fetch` or `scan-history`. Receipt is an early open-source prototype. The source repository and [landing page](https://juaandominguez.github.io/receipt/) are public under Apache-2.0; there is no stable release or support SLA yet.

## Quick start

Requires Node.js 22.13 or newer, pnpm 11.25.0, and Git.

For source users, continue with the checkout below. The user-scoped curl and PowerShell installers become available after the first stable release; see [Install Receipt](docs/installation.md).

```sh
pnpm install --frozen-lockfile
pnpm build
node packages/cli/dist/cli.js init
node packages/cli/dist/cli.js discover
node packages/cli/dist/cli.js extract
# Review rules.candidates.yaml, then manually add at least one confirmed rule
# with an explicit deterministic check to rules.lock.yaml.
node packages/cli/dist/cli.js validate
node packages/cli/dist/cli.js check
```

The `extract` command writes suggestions only and refuses to overwrite a draft unless you pass `--force`. Receipt enforces only entries in `rules.lock.yaml`; an empty lockfile cannot produce a verification receipt. `receipt.yaml` can set `instructionSources` to repository-relative globs to narrow discovery and `agentPatterns` to map literal metadata patterns to agent names. Start in warn mode; check output is saved atomically to `receipt.json` and `receipt.sarif` in the repository root. `fail` mode returns a nonzero status for error-severity failures or checks that cannot verify.

To build Receipt and see an end-to-end violation and receipt without changing your repository, run:

```sh
pnpm demo
```

This creates a temporary example repository, runs the checker, and leaves the JSON and SARIF
receipts there for inspection. It does not modify the current repository. To try Receipt on your
own repository instead, use the commands above after reviewing and approving its candidate rules.

## Commands

- `init` creates starter `receipt.yaml` and `rules.lock.yaml` files. Generated reports and candidate drafts are excluded from future scans by default.
- `discover` lists supported instruction files.
- `extract` turns imperative-looking sentences into a review draft. It does not approve rules.
- `scan` exports pending rule candidates from a reviewed public GitHub repository as reproducible JSON or CSV. `scan-history` separately exports bounded merged-PR changes with cautious attribution. Both scan commands require an explicit permission confirmation; network access occurs only when requested. See [the scanner method](docs/research-scanner.md).
- `validate` validates configuration and the approved lockfile.
- `check` evaluates locked rules against changes since `HEAD`, including untracked files.

Run `node packages/cli/dist/cli.js <command> --help` for options. Check types are `required-path`, `forbidden-path`, `glob`, `diff-regex`, `source-requires-test`, `dependency-allowlist`, `dependency-denylist`, `naming-pattern`, `forbidden-import`, and `forbidden-call`.

For contributors, `pnpm check` runs formatting, ESLint, Action metadata/shell checks and an offline Action smoke run, build, TypeScript checks, generated-schema drift checking, and tests. CI runs this gate on Node.js 22 and 24 on Linux and macOS. When changing a shared contract, run `pnpm schema:generate`, commit the resulting files under `schemas/`, then run `pnpm check`.

The optional GitHub Action checks pull request changes against the event base SHA, returns JSON/SARIF receipt paths, supports warn/fail gates, and can update one counts-only comment or upload short-lived reports when explicitly enabled. See [the Action setup and permission guide](docs/github-action.md). The Action is not yet a stable, versioned dependency; downstream users should pin a reviewed full commit SHA.

The benchmark harness produces reproducible, hashed reports; included smoke cases are synthetic only. A double-reviewed 200-case `diff-regex` sample and an independently labeled 260-case structural sample each met the plan's numeric false-positive-rate threshold. The structural sample has only 12 positive cases and comes from one repository, so these results do not support broad accuracy claims. See [the benchmark protocol](docs/benchmark.md) for results, limits, and provenance requirements.

The optional [performance harness](docs/performance.md) measures full CLI latency on a generated 500-file change set against the product plan's runtime targets. Its synthetic results do not establish accuracy or customer performance.

## Project operations

See the [operator guide](docs/operator-guide.md) for installation, repository setup, safe Action rollout, scanning, and troubleshooting. The [changelog](CHANGELOG.md) records unreleased project work. The [landing page](https://juaandominguez.github.io/receipt/) explains the current prototype.

The source is public for evaluation, but it is not a production-ready merge gate and no stable release has been published. Keep warn mode until wider validation supports stronger claims. See the [roadmap](ROADMAP.md), [contribution guide](CONTRIBUTING.md), [security policy](SECURITY.md), and [release operations](RELEASING.md) before proposing changes or preparing a release. GitHub issue and pull request templates are in `.github/ISSUE_TEMPLATE/` and `.github/PULL_REQUEST_TEMPLATE.md`.

## Rule example

```yaml
version: 1
rules:
  - id: source-needs-test
    text: Source changes need a corresponding test change
    source: { file: AGENTS.md, line: 8 }
    severity: error
    check:
      type: source-requires-test
      source: 'src/**/*.{ts,tsx,js,jsx}'
      tests: '**/*.{test,spec}.{ts,tsx,js,jsx}'
```

Rules must be reviewed and committed by the repository owner. A missing or unreadable source file is reported as `cannot-verify`, never as a pass. Regex checks run in a worker with a time limit and bounded line/file input. Structural checks parse changed JavaScript and TypeScript files in a bounded worker. Unsupported, unreadable, invalid, or oversized inputs become `cannot-verify`.

## Privacy and limitations

The verification CLI reads local files and Git metadata and writes local output. It does not run repository code, upload source, use telemetry, or call an LLM. Only explicitly opted-in scan commands make outbound HTTPS requests, limited to unauthenticated public GitHub API endpoints. `scan-history` may include public PR patch text in its local output. Agent attribution is `unknown` without a supplied GitHub event; the Action uses limited metadata hints and records their evidence. The benchmarks are narrow and do not establish reliability across repositories; keep warn mode until wider validation supports stronger gates. Use GitHub's private vulnerability reporting form linked from [SECURITY.md](SECURITY.md) for sensitive reports.
