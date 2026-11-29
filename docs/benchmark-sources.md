# Benchmark source review

Reviewed 2026-11-29 to answer whether an existing public GitHub benchmark can satisfy Receipt's accuracy gate. This is a data-sourcing assessment, not legal clearance.

## What qualifies

A public repository can be a source for candidate cases when its exact revision is identifiable and its license and repository policies support the intended collection and retention. Popularity alone is not permission. Check each source repository represented by a case; a dataset's license does not necessarily relicense its embedded code. Keep source notices and attribution, and store benchmark fixtures privately unless redistribution is separately cleared.

Receipt needs labels for a different question than most coding-agent benchmarks ask: whether a changed code artifact violates a specific, approved deterministic rule. Every authorized case must have two independent human labels (`violation`, `compliant`, or `ambiguous`). Disagreements need a third human adjudication. Only at least 200 classifiable, non-ambiguous cases count toward the current false-positive-rate gate.

## Candidate reviewed: `findalexli/agentsmd-rl`

The repository describes 609 code-change tasks for following agent instruction files and 2,482 tasks for authoring or editing those files, derived from merged GitHub pull requests. Its first corpus measures whether an agent solves a task under repository instructions; the second measures whether it reproduces distinctive edits from a gold patch. Its optional convention rubrics use LLM judges, and the README explicitly describes those rubrics as monitoring signals rather than the binary task reward. Those task labels are not independent human labels of Receipt's deterministic findings, so the corpus cannot be used as a drop-in Receipt accuracy benchmark. See the [project README](https://github.com/findalexli/agentsmd-rl) and [data-construction method](https://github.com/findalexli/agentsmd-rl/blob/master/research/data_mining_pipeline.md).

The reviewed GitHub repository listing did not show a top-level license file or license declaration. Do not copy its task fixtures into Receipt's benchmark unless its maintainers and the licenses of the underlying source repositories provide a clear basis for that use. This is not a conclusion about the legal status of its data; it is a reason not to select it on the evidence currently available.

## Candidate research: context-file compliance studies

The November 2026 study [Do They Do as They Are Told?](https://arxiv.org/abs/2611.13709) describes a corpus linking agent-authored commits to context-file snapshots and operationalized instruction proxies. It is relevant for discovering candidate repositories and instructions, but it does not supply Receipt's double-reviewed check outcomes. Any reuse would still require locating the replication assets, checking their terms and each underlying repository's license, reconstructing exact revisions, and having two humans label each Receipt case.

## Current decision and next steps

No reviewed off-the-shelf dataset currently clears all of these requirements. The low-risk route is to select one or more permissively licensed repositories with agent instruction files, pin their revisions, use the scanner only for candidate discovery, and have two reviewers independently label Receipt cases. Keep the resulting dataset outside the repository while source rights and employment/IP constraints remain unresolved. The review and merge tooling must preserve disagreements for adjudication rather than silently resolving them.
