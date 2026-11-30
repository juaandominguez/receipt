# Receipt Delivery Plan

Statuses: `BACKLOG`, `READY`, `IN_PROGRESS`, `BLOCKED`, `REVIEW`, `DONE`.

## Milestone 0 — Private prototype quality

| Status      | Task                                        | Acceptance criteria                                                                                                                                                                                                                                                                                           |
| ----------- | ------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| DONE        | Establish workspace package boundaries      | Schema, core, extraction, and CLI packages have explicit APIs and dependency direction; recursive build succeeds                                                                                                                                                                                              |
| DONE        | Freeze shared contracts                     | Strict Zod contracts, versioned JSON Schema artifacts, duplicate-ID checks, repository-relative path validation                                                                                                                                                                                               |
| DONE        | Collect Git changes reliably                | NUL-delimited filenames, staged/unstaged/untracked/deleted/renamed handling, first-commit support, explicit error outside Git                                                                                                                                                                                 |
| DONE        | Make checks safe and accurate               | Changed-path semantics, symlink/path containment, binary/oversize handling, bounded regex worker, honest four-state results                                                                                                                                                                                   |
| DONE        | Add regression and CLI integration coverage | 22+ tests across schemas, checks, extraction, Git edge cases, receipt output, and CLI flow                                                                                                                                                                                                                    |
| DONE        | Finish first-run experience                 | Example repo, install quick start under five minutes, rule authoring guide, receipt explanation                                                                                                                                                                                                               |
| DONE        | Validate extraction usefulness              | Project owner rated 87 candidates from 19 repositories: 62 sensible, 8 borderline, 17 not-sensible (71.3% sensible); the 70% exploratory-sample threshold is met (see `docs/extraction-validation.md`)                                                                                                        |
| IN_PROGRESS | Add labelled accuracy benchmark             | Runner and blinded workflow are in place; 200 Next.js candidate cases are staged privately (120 explicit agent co-author trailers, 80 unknown); still need two independent human reviews, adjudication where needed, and >=200 classifiable cases with <10% false positives (see `docs/benchmark-sources.md`) |
| REVIEW      | Measure 500-file CLI performance            | Local Linux x64 (Ryzen 7 3700X): Node 22.23.5 p50/p95 2.080/2.202s and Node 24.22.3 1.910/2.136s over 15 runs; CI now measures all Node 22/24 Linux/macOS combinations, pending hosted results                                                                                                                |

## Milestone 1 — Open-source MVP readiness

| Status  | Task                                           | Acceptance criteria                                                                                                                                                                                                                                                                        |
| ------- | ---------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| REVIEW  | CI and supply-chain baseline                   | Full `pnpm check` passed locally on Node 24.22.3 on 2026-11-30 (59 tests); Node 22/24 Linux/macOS hosted matrix, immutable Action pins, frozen lockfile install, dependency review and audit, and narrow permissions remain part of the release baseline; hosted results are still pending |
| REVIEW  | Contribution and security operations           | Contributor guide, security reporting instructions, release checklist, update cadence, support expectations, structured issue and PR templates                                                                                                                                             |
| REVIEW  | Agent attribution                              | Co-author, bot, PR-label, branch, or note evidence with confirmed/probable/unknown distinctions; receipts identify repo, PR, base, and head                                                                                                                                                |
| REVIEW  | GitHub Action                                  | Least privilege, fork-safe PR handling, one updated PR comment, check status, warn/fail gate, JSON/SARIF artifacts                                                                                                                                                                         |
| REVIEW  | Release supply chain                           | SBOM, signed tags/artifacts, provenance, checksum verification, dependency review, no secret-bearing build logs                                                                                                                                                                            |
| BLOCKED | Publish repository and finalize release review | Apache-2.0 selected and included in the private repo; still need name review, applicable employment/IP clearance for public release, and explicit owner authorization to publish                                                                                                           |

## Milestone 2 — Validation and distribution

| Status      | Task                                | Acceptance criteria                                                                                                                                                                        |
| ----------- | ----------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| IN_PROGRESS | Private repository validation       | Only authorized repositories; measured precision, recall, ambiguity, setup time, runtime, and failure modes                                                                                |
| READY       | External problem discovery          | When permitted: 10–15 interviews; >=8 of 15 recall recent pain, >=5 willing to test, >=3 identify budget paths; pseudonymous notes only                                                    |
| READY       | Pilot and pricing evidence          | Before public MVP: >=3 external teams running CI and >=5 written pricing commitments; test pricing hypotheses before cloud work                                                            |
| READY       | Landing page and prototype test     | After applicable activity clearance: reproducible demo, qualified pilot interest, first-receipt activation measured only where permitted, no unsupported claims or payment promises        |
| READY       | Accurate demos and launch materials | Reproducible demo, no unsupported market claims, and review against applicable launch gates                                                                                                |
| REVIEW      | Research scanner                    | Public data only where license/terms permit; pinned repo/PR revisions, cautious attribution confidence, bounded patches, documented methodology/limitations, reproducible JSON/CSV exports |

## Milestone 3 — Adoption-gated product

| Status  | Task                  | Acceptance criteria                                                                                                                  |
| ------- | --------------------- | ------------------------------------------------------------------------------------------------------------------------------------ |
| BACKLOG | Cloud beta            | Start only after >=3 design partners willing to pay and >=20 weekly active repositories; metadata-minimizing privacy/security design |
| BACKLOG | Commercial operations | Billing, identity, audit, retention, DPA/SLA, support, incident response, and backup/recovery ownership defined before customer data |
| BACKLOG | Telemetry             | Explicit opt-in only; aggregate counts only; no source code or repository names; documented disable path                             |
| BACKLOG | MCP and judged checks | Separate product gate; BYO key, sampled, labelled, opt-in, and reported separately from deterministic results                        |

## Gates that stay explicit

| Status  | Gate                                     | Evidence required                                                                                                      |
| ------- | ---------------------------------------- | ---------------------------------------------------------------------------------------------------------------------- |
| BLOCKED | External publication/commercial activity | Applicable employment and IP review; written clearance where required; license and name review; owner authorization    |
| BLOCKED | Hosted product                           | Customer demand, privacy/security architecture, retention decisions, operational owner, support plan, and legal review |
