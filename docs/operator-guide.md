# Operator guide

This guide is for repository maintainers running Receipt in a real codebase. Receipt is a private prototype: start in **warn** mode, review each rule, and treat output as advisory until your own labeled validation supports stronger claims. See [the limitations](limitations.md), [benchmark protocol](benchmark.md), and [release guide](../RELEASING.md).

## Requirements

- Node.js 22.13 or newer
- pnpm 11.25.0
- Git

Receipt's local verification commands do not need network access. Only the explicitly requested research scanner contacts public GitHub API endpoints.

## Install and build

```sh
git clone <your-repository-url>
cd <your-repository>
pnpm install --frozen-lockfile
pnpm build
```

For contributors, run `pnpm check` before proposing changes. See [CONTRIBUTING.md](../CONTRIBUTING.md) for the full quality gate.

## Initialize a repository

```sh
node /path/to/receipt/packages/cli/dist/cli.js init
```

Or install the CLI through your chosen internal distribution method. The init command creates `receipt.yaml` and an empty `rules.lock.yaml` without overwriting existing files. Commit these files only after reviewing them.

Discover and draft possible instructions:

```sh
receipt discover
receipt extract
```

`extract` makes suggestions; it does not approve them. Review `rules.candidates.yaml`, check the source and line yourself, and manually add only clear rules with deterministic checks to `rules.lock.yaml`. Validate before checking:

```sh
receipt validate
receipt check --mode warn
```

Receipt writes `receipt.json` and `receipt.sarif` atomically. An empty lockfile cannot produce a verification receipt. Missing or unreadable inputs produce `cannot-verify`, never a pass.

## Configure scope and attribution

`receipt.yaml` may narrow instruction discovery with repository-relative `instructionSources` globs and map agent metadata using `agentPatterns`. Patterns are literal, case-insensitive substrings with a maximum of 50 entries; they are not regular expressions. Review these mappings for collisions and keep them scoped to known bot logins, branch names, labels, or co-author text. Attribution falls back to `unknown` when evidence is absent.

Supported deterministic checks are `required-path`, `forbidden-path`, `glob`, `diff-regex`, `source-requires-test`, `dependency-allowlist`, `dependency-denylist`, `naming-pattern`, `forbidden-import`, and `forbidden-call`. Structural checks parse changed JavaScript and TypeScript files in a bounded worker; see [rule authoring](rules.md) for scope, limits, and examples.

## Use the GitHub Action carefully

Follow [the Action setup guide](github-action.md). Pin the Action to a reviewed full commit SHA before using it downstream. Start with `mode: warn`; enable fail mode only after your own review process and labeled benchmark support it. Keep permissions minimal and avoid broad workflow write permissions. Counts-only comments and report uploads are opt-in.

## Research scanner and benchmark

The `scan` and `scan-history` commands export candidates from public GitHub repositories only after explicit confirmation. Outputs can contain source excerpts or public PR patch text; store them as carefully as source code. Review the [scanner method](research-scanner.md) and [benchmark protocol](benchmark.md) before collecting data.

Synthetic smoke cases validate the harness only. The first private benchmark has 200 double-reviewed, classified `diff-regex` cases and meets the plan's numeric false-positive-rate threshold, but includes only one positive case; its precision and recall estimates are therefore weak. It does not evaluate structural checks. Do not describe the tool as broadly accurate or validated, or use fail mode as a general merge gate, until wider repository and external validation support those claims.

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
