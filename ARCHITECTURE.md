# Receipt Architecture

Receipt is a local-first verifier for engineering rules that people have explicitly approved. The repository is a pnpm TypeScript workspace. v0.1 discovers instruction sources, drafts candidates for review, validates an approved lockfile, checks local Git changes, and writes JSON and SARIF receipts. Action receipts include validated repository and pull request identity, including the PR base and head SHAs.

## Package boundaries

| Package            | Responsibility                                                                                                  | Dependencies                                 |
| ------------------ | --------------------------------------------------------------------------------------------------------------- | -------------------------------------------- |
| `@receipt/schema`  | Zod contracts for rules, config, findings, and receipts; generated JSON Schema                                  | Zod                                          |
| `@receipt/core`    | Git change collection, deterministic checks, bounded regex and TypeScript AST workers, receipt/SARIF formatting | Schema, picomatch, TypeScript                |
| `@receipt/extract` | Instruction source discovery and pending rule-candidate drafts                                                  | Schema types, picomatch                      |
| `@receipt/scan`    | Reproducible research exports from reviewed public GitHub repositories                                          | Core, schema, extract                        |
| `@receipt/cli`     | Commands, local files, terminal output, and gate exit codes                                                     | Schema, core, extract, scan, Commander, YAML |

The dependency direction is CLI → core/extract/scan/schema; scan → core/extract/schema; extract → schema types; core → schema. Schema and extract do not depend on the CLI. Cloud and MCP packages remain deferred until their roadmap gates. The current structural parser choice and its language limits are recorded in [ADR 0001](docs/decisions/0001-structural-parser.md).

## Data flow

Instruction files are discovered using supported defaults or repository-relative globs in `receipt.yaml`. Extraction is heuristic and writes candidates marked `pending`. Only rules manually added to `rules.lock.yaml` are executed. The schema package generates JSON Schema v2020-12 from the Zod contracts. Git state and check results flow to one receipt model with `pass`, `fail`, `not-applicable`, and `cannot-verify` states.

## Check semantics

- Required/forbidden path checks inspect repository paths and reject traversal or symlinks resolving outside the root.
- Glob checks apply to changed, extant paths. An unchanged matching file does not make a change-set glob pass or fail.
- Diff regex checks inspect added lines only. Inputs are size-bounded, and matching runs in a worker with a timeout. A timeout, oversized line, binary file, or incomplete scan becomes `cannot-verify`.
- Source-requires-test checks compare changed paths against configured globs.
- Dependency checks inspect JSON manifests without running package managers or repository code.
- Naming checks run in the same bounded regex worker.
- Forbidden-import and forbidden-call checks parse changed JavaScript/TypeScript files in a bounded worker. They match exact module strings and syntactic callee names without resolving aliases.

`warn` is the default gate. `fail` exits nonzero for an error-severity `fail` or `cannot-verify`. Internal setup or Git errors exit with a separate CLI error code and no receipt is presented as a successful verification.

## Trust and privacy

Repository files, Git status output, instruction sources, and YAML are untrusted. Receipt parses data but does not execute project code. Git diff disables external diff and text conversion drivers. Symlinks are not traversed during discovery. Text and manifest reads have explicit limits. Structural parsing runs in a worker with memory, file-count, input-size, and time limits. Terminal control characters in evidence are escaped. Receipt writes local files atomically with owner-only permissions. Verification makes no network calls. Research scan network requests are explicit opt-ins, bounded, unauthenticated reads of public GitHub REST endpoints; history exports can include PR patch text. Telemetry, LLM checks, GitHub write integrations, and hosted services are out of scope.

## Compatibility and versioning

Node.js 22.13+ is the current minimum; CI covers Node.js 22 and 24. Contracts are versioned in the file and receipt models. A future published package needs a documented semver policy, a supported-version window, public license/name decisions, and release provenance.
