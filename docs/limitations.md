# Prototype Limitations

Receipt v0.1 checks repository conventions; it is not a security scanner, code reviewer, or proof that an agent followed every instruction.

- Candidate extraction uses simple sentence heuristics. It is expected to propose irrelevant and incomplete candidates.
- Only locked rules run. A plain-language instruction does not become enforceable by itself.
- Glob rules inspect changed paths. Diff regex checks only inspect added lines, not surrounding context or deleted lines.
- Structural import and call checks analyze complete changed JavaScript/TypeScript files. They use exact syntax matches and do not resolve aliases, computed property calls, or type-level semantics.
- The human-labeled benchmark covers `diff-regex` only. Structural checks have unit and synthetic smoke coverage but no human-labeled accuracy result yet.
- Source-requires-test looks for any changed test path matching the configured test glob; it does not infer a one-to-one source/test relationship.
- Dependency allow/deny checks inspect current JSON manifests, not just dependency changes in the current diff.
- Agent attribution relies on optional repository pull request metadata. It is evidence about labels, branch names, and notes, not proof of who authored code.
- A two-reviewer, 200-case public-repository benchmark met the plan's numeric false-positive-rate threshold (0.50%). It contains only one positive case, so precision is 50% and recall is 100%; these estimates are too sensitive to support broad accuracy claims or a general fail-mode merge gate.
- There is a GitHub Action, but it needs a trusted immutable revision and an actual GitHub runner review before downstream use. Receipt has no public release, hosted service, telemetry, or LLM check.

Use `warn` mode during evaluation. Do not treat the prototype as a merge gate until a labelled benchmark and external team use show that its checks are sufficiently accurate for the intended repository.
