# Operator guide

This guide is for repository maintainers running Receipt in a real codebase. Receipt is an early public prototype: start in **warn** mode, review each rule, and treat output as advisory until your own labeled validation supports stronger claims. See [the limitations](limitations.md), [benchmark protocol](benchmark.md), and [release guide](../RELEASING.md).

## Requirements

- Node.js 22.13 or newer
- pnpm 11.25.0
- Git

Receipt's local verification commands do not need network access. Only the explicitly requested research scanner contacts public GitHub API endpoints.

## Install and build

The CLI is currently an unpublished workspace package. For source-based use, build Receipt from its checkout, then point it at the separate target repository:

```sh
git clone <receipt-repository-url> /path/to/receipt-source
cd /path/to/receipt-source
pnpm install --frozen-lockfile
pnpm build
```

From a second terminal, initialize and check the repository you want to inspect:

```sh
cd /path/to/your-repository
RECEIPT_CLI=/path/to/receipt-source/packages/cli/dist/cli.js
node "$RECEIPT_CLI" init
node "$RECEIPT_CLI" discover
node "$RECEIPT_CLI" extract
```

Review `rules.candidates.yaml`, manually add at least one confirmed rule with an explicit deterministic check to `rules.lock.yaml`, then validate and check:

```sh
node "$RECEIPT_CLI" validate
node "$RECEIPT_CLI" check --gate warn
```

Replace both placeholder paths with local paths. The `init` command creates starter `receipt.yaml` and empty `rules.lock.yaml` files without overwriting existing files. Commit these files only after reviewing them. For contributors changing Receipt itself, run `pnpm check` before proposing changes; see [CONTRIBUTING.md](../CONTRIBUTING.md) for the full quality gate.

Receipt writes `receipt.json` and `receipt.sarif` atomically. An empty lockfile cannot produce a verification receipt. Missing or unreadable inputs produce `cannot-verify`, never a pass.

## Configure scope and attribution

`receipt.yaml` may narrow instruction discovery with repository-relative `instructionSources` globs and map agent metadata using `agentPatterns`. Patterns are literal, case-insensitive substrings with a maximum of 50 entries; they are not regular expressions. Review these mappings for collisions and keep them scoped to known bot logins, branch names, labels, or co-author text. Attribution falls back to `unknown` when evidence is absent.

Supported deterministic checks are `required-path`, `forbidden-path`, `glob`, `diff-regex`, `source-requires-test`, `dependency-allowlist`, `dependency-denylist`, `naming-pattern`, `forbidden-import`, and `forbidden-call`. Structural checks parse changed JavaScript and TypeScript files in a bounded worker; see [rule authoring](rules.md) for scope, limits, and examples.

## Use the GitHub Action carefully

Follow [the Action setup guide](github-action.md). Pin the Action to a reviewed full commit SHA before using it downstream. Start with `mode: warn`; enable fail mode only after your own review process and labeled benchmark support it. Keep permissions minimal and avoid broad workflow write permissions. Counts-only comments and report uploads are opt-in.

## Research scanner and benchmark

The `scan` and `scan-history` commands export candidates from public GitHub repositories only after explicit confirmation. Outputs can contain source excerpts or public PR patch text; store them as carefully as source code. Review the [scanner method](research-scanner.md) and [benchmark protocol](benchmark.md) before collecting data.

Synthetic smoke cases validate the harness only. The private 200-case Next.js `diff-regex` sample and its 260-case structural sample meet the numeric false-positive-rate threshold. The structural sample classified 248 cases (12 positives) and had 12 abstentions. Independently reviewed structural samples from Playwright (63 cases, 4 positives) and Angular (29 cases, 5 positives) also had zero observed false positives and false negatives, but are small purposive samples. Results remain narrow and per-repository; positive counts are too small to support broad recall claims. Do not describe the tool as broadly accurate or validated, or use fail mode as a general merge gate, until wider repository and external validation support those claims. See the [benchmark report](benchmark.md) for results and [source review](benchmark-sources.md) for source policy and limitations.

## Performance measurement

Run `pnpm performance:benchmark` on a clean, idle machine and retain the generated environment and timing metadata. See [performance methodology](performance.md). The included synthetic workload is an engineering target check, not a customer-performance claim.

## Common issues

- **No rules were checked:** confirm that `rules.lock.yaml` contains reviewed entries and that `receipt validate` succeeds.
- **A result is `cannot-verify`:** inspect the reason and input limits; fix the missing or unsupported input rather than treating it as a pass.
- **An extraction draft is already present:** review it or remove it explicitly before re-running, or pass the documented `--force` option.
- **The Action cannot resolve a base SHA:** check event context and checkout configuration; the Action must receive the pull request base SHA.
- **A benchmark fails its accuracy criterion:** inspect labels and classifiable-case counts; do not waive the criterion by counting abstentions or ambiguous cases.

## Operational boundaries

The local CLI does not run repository code, upload source, use telemetry, or call an LLM. Reports remain in the repository unless you explicitly upload them. Keep `receipt.json`, SARIF, candidate drafts, and benchmark data out of public artifacts unless reviewed. For current release gates and unresolved work, see [TASKS.md](../TASKS.md) and [ROADMAP.md](../ROADMAP.md).
