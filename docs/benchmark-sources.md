# Benchmark source review

Reviewed 2026-11-29 to answer whether an existing public GitHub benchmark can satisfy Receipt's accuracy gate. This is a data-sourcing assessment, not legal clearance.

## What qualifies

A public repository can be a source for candidate cases when its exact revision is identifiable and its license and repository policies support the intended collection and retention. Popularity alone is not permission. Check each source repository represented by a case; a dataset's license does not necessarily relicense its embedded code. Keep source notices and attribution, and store benchmark fixtures privately unless redistribution is separately cleared.

Receipt needs labels for a different question than most coding-agent benchmarks ask: whether a changed code artifact violates a specific, approved deterministic rule. Every authorized case must have two independent human labels (`violation`, `compliant`, or `ambiguous`). Disagreements need a third human adjudication. Only at least 200 classifiable, non-ambiguous cases count toward the current false-positive-rate gate.

## Candidate reviewed: `findalexli/agentsmd-rl`

The repository describes 609 code-change tasks for following agent instruction files and 2,482 tasks for authoring or editing those files, derived from merged GitHub pull requests. Its first corpus measures whether an agent solves a task under repository instructions; the second measures whether it reproduces distinctive edits from a gold patch. Its optional convention rubrics use LLM judges, and the README explicitly describes those rubrics as monitoring signals rather than the binary task reward. Those task labels are not independent human labels of Receipt's deterministic findings, so the corpus cannot be used as a drop-in Receipt accuracy benchmark. See the [project README](https://github.com/findalexli/agentsmd-rl) and [data-construction method](https://github.com/findalexli/agentsmd-rl/blob/master/research/data_mining_pipeline.md).

The reviewed GitHub repository listing did not show a top-level license file or license declaration. Do not copy its task fixtures into Receipt's benchmark unless its maintainers and the licenses of the underlying source repositories provide a clear basis for that use. This is not a conclusion about the legal status of its data; it is a reason not to select it on the evidence currently available.

## Provisional source: `vercel/next.js`

The Next.js repository is public, reports an MIT license, and has a root `AGENTS.md`; the project has about 144,000 GitHub stars. The license and instruction file are linked here: [MIT license](https://github.com/vercel/next.js/blob/canary/license.md), [AGENTS.md](https://github.com/vercel/next.js/blob/canary/AGENTS.md). The history sample was pinned to default-branch revision `b85ec51918eba813a7a61339de7c8d2888be1187` on 2026-11-29 and retained only under `/tmp`.

The first two bounded history pages yielded 20 merged PRs: 18 with unknown attribution, one probable `claude`, one probable `claude-code`, and none confirmed. This is too little high-confidence agent evidence for a representative Receipt benchmark. The candidate-rule scan failed closed at a configured GitHub response-size limit before producing an export, and further unauthenticated history paging stopped at HTTP 403. No source patches or labels were added to the repository. Revisit this source only with a higher-quota authorized research workflow and after checking each selected path's applicable license and policy.

This demonstrates that a popular licensed repository can provide a possible source, not that its history is an authorized, representative, or already labeled Receipt dataset. The independent reviewers still need to label Receipt's outcomes themselves.

### Expanded local history sample

A bounded, blob-filtered Git checkout pinned to `b85ec51918eba813a7a61339de7c8d2888be1187` exposed 10,000 commits without relying on the rate-limited pull-request API. Among those commits, 300 had an explicit agent co-author trailer; 142 changed test paths, and 138 had the applicable `check()` instruction in the root `AGENTS.md` at the change's base revision.

Two hundred unique test-changing pull requests with that instruction present at their base were staged as private review candidates. Of these, 120 include an explicit agent co-author trailer and 80 have unknown attribution. A preliminary Receipt regex pass found two added `check()` lines in the selected cases; these were candidate findings, not labels. Each candidate includes its source instruction, full pull-request diff, and the pinned MIT license notice. Separate review packets omit the pull request, commit, and attribution metadata and are stored with owner-only permissions under the ignored local path `.receipt/benchmark/nextjs-2026-11-29/`. No source patches, candidate dataset, review packets, or results are committed.

On 2026-11-30, two distinct reviewers independently labeled all 200 cases. They agreed on every case: one `violation`, 199 `compliant`, and no `ambiguous` labels. The Node.js 24.22.3 Linux x64 report classified all cases with zero abstentions: 192 `pass`, six `not-applicable`, and two `fail` (one true positive and one false positive). Per-rule runtime was 25.636 ms mean, 25.77 ms p50, and 29.688 ms p95. It measured a 0.50% false-positive rate (1 false positive among 199 compliant cases), a 0% false-negative rate, 50% precision, and 100% recall. The numerical criterion of at least 200 classified cases and false-positive rate below 10% is met. The dataset's `setupSeconds` is `null`; candidate assembly time was not measured. All cases use the `diff-regex` check type; this benchmark does not evaluate the structural checks added later. The report was rerun against the post-structural-check engine; its canonical labeled-dataset SHA-256 is `ecc4fd0817e7d481e3211a74a9a9d36fe43f4defc0052249178c4a50d209f411`.

This is a narrow pass: only one case was labeled `violation`, so precision and recall are highly sensitive to individual cases and do not establish robust performance on other repositories. The 80 unknown-attribution cases remain visibly unknown in the private candidate data; attribution is not inferred from code style. The runner cannot verify that reviewers were independent or that their labels are correct.

An exploratory counterfactual changed the evaluator to the structural `forbidden-call` check while retaining the existing labels. All 200 cases returned `cannot-verify`: the reviewed fixtures contain only `AGENTS.md`, the license, and the PR diff, not the complete changed source files (1,347 in-scope test files are absent). The labels were not re-reviewed against the structural check's whole-file scope. This is a fixture limitation, not structural accuracy evidence; a structural benchmark needs complete source snapshots and a fresh review.

### Full-source structural candidate (fresh review pending)

A new private candidate set contains 260 distinct Next.js pull requests. It retains the original 200 cases with their labels removed and adds 60 distinct pull requests selected deterministically from the pinned 10,000-commit history. Added cases require co-author metadata, the same `check()` instruction in root `AGENTS.md` at the base revision, and a changed JavaScript or TypeScript test path. Each candidate includes the complete source snapshots for changed in-scope files and a patch limited to those test files; the full changed-path list remains intact. Every reconstructed source file was checked against its Git blob ID at the exact case commit. The candidate and blinded review packets remain under the ignored, owner-only `.receipt/benchmark/nextjs-structural-full-sources/` path.

Two distinct blinded packets are prepared against the same candidate hash, with no labels copied from the earlier `diff-regex` review. Before human review, a diagnostic run produced 206 `pass`, 12 `fail`, 30 `not-applicable`, and 12 `cannot-verify` outcomes. Thus 218 cases reached a structural `pass` or `fail`, 30 did not match the declared JavaScript/TypeScript test scope, and 12 abstained. These are evaluator behavior counts only, not accuracy evidence. Fresh independent labels, the false-positive/negative rates, and the structural accuracy gate remain pending.

## Candidate research: context-file compliance studies

The November 2026 study [Do They Do as They Are Told?](https://arxiv.org/abs/2611.13709) describes a corpus linking agent-authored commits to context-file snapshots and operationalized instruction proxies. It is relevant for discovering candidate repositories and instructions, but it does not supply Receipt's double-reviewed check outcomes. Any reuse would still require locating the replication assets, checking their terms and each underlying repository's license, reconstructing exact revisions, and having two humans label each Receipt case.

## Current decision and next steps

No reviewed off-the-shelf dataset supplied Receipt's labels; the Next.js sample now meets the plan's numeric accuracy criterion through private double review. Keep the resulting dataset and report outside the repository while source rights and employment/IP constraints remain unresolved. Gather more positive cases and validation on additional authorized repositories before making broad accuracy claims or using fail mode as a general merge gate. The review and merge tooling preserves disagreements for adjudication rather than silently resolving them.
