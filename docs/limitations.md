# Prototype Limitations

Receipt v0.1 checks repository conventions; it is not a security scanner, code reviewer, or proof that an agent followed every instruction.

- Candidate extraction uses simple sentence heuristics. It is expected to propose irrelevant and incomplete candidates.
- Only locked rules run. A plain-language instruction does not become enforceable by itself.
- Glob rules inspect changed paths. Diff regex checks only inspect added lines, not surrounding context or deleted lines.
- Source-requires-test looks for any changed test path matching the configured test glob; it does not infer a one-to-one source/test relationship.
- Dependency allow/deny checks inspect current JSON manifests, not just dependency changes in the current diff.
- Agent attribution relies on optional repository pull request metadata. It is evidence about labels, branch names, and notes, not proof of who authored code.
- A 200-case private candidate set is staged for independent human review. Review is still pending, so Receipt's false-positive and false-negative rates have not been established.
- There is a GitHub Action, but it needs a trusted immutable revision and an actual GitHub runner review before downstream use. Receipt has no public release, hosted service, telemetry, or LLM check.

Use `warn` mode during evaluation. Do not treat the prototype as a merge gate until a labelled benchmark and external team use show that its checks are sufficiently accurate for the intended repository.
