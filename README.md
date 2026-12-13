# Receipt

Receipt checks whether local code changes follow engineering rules that a human has explicitly approved. Its verification commands work locally without network access; the research scanner uses the network only when explicitly invoked with `scan --fetch` or `scan-history`. Receipt is an early open-source prototype. The source repository and [landing page](https://juaandominguez.github.io/receipt/) are public under Apache-2.0; there is no stable release or support SLA yet.

## Quick start

Requires Node.js 22.13 or newer, pnpm 11.25.0, and Git.

For source users, continue with the checkout below. The user-scoped curl and PowerShell installers become available after the first stable release; see [Install Receipt](docs/installation.md).

```sh
pnpm install --frozen-lockfile
pnpm demo
```

This builds Receipt and runs a temporary example that checks a deliberate change against two pre-approved example rules, then writes JSON and SARIF receipts without changing your repository. It demonstrates the check step only. For the full workflow and a short [product demo](docs/demo.md), see the [operator guide](docs/operator-guide.md): discover instructions, review extracted candidates, add confirmed rules to `rules.lock.yaml`, then validate and check. Extraction never approves rules on its own.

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

The benchmark harness produces reproducible, hashed reports; included smoke cases are synthetic only. A double-reviewed 200-case `diff-regex` sample and the 248-classifiable-case Next.js structural sample meet the plan's numeric threshold. Independently reviewed Playwright (63 cases, 4 positives) and Angular (29 cases, 5 positives) structural samples add repository coverage. Each structural sample has zero observed false positives and false negatives, but the smaller samples and low positive counts do not support broad accuracy claims; keep results separate by repository. See [the benchmark protocol](docs/benchmark.md) for per-repository results, limits, and provenance requirements.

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

The verification CLI reads local files and Git metadata and writes local output. It does not run repository code, upload source, use telemetry, or call an LLM. Only explicitly opted-in scan commands make outbound HTTPS requests, limited to unauthenticated public GitHub API endpoints. `scan-history` may include public PR patch text in its local output. Agent attribution is `unknown` without a supplied GitHub event; the Action uses limited metadata hints and records their evidence. Structural samples now cover three repositories, but positive counts remain small and results do not establish reliability across projects; keep warn mode until broader validation supports stronger gates. Use GitHub's private vulnerability reporting form linked from [SECURITY.md](SECURITY.md) for sensitive reports.
