# Accuracy benchmark

The benchmark runner is a measurement tool, not evidence by itself. `benchmarks/smoke.v1.json` contains synthetic cases used only to verify the harness. Its scores must not be described as Receipt accuracy or used to clear a launch gate.

## Run a labeled private set

After building Receipt, pass an authorized dataset:

```sh
pnpm benchmark -- --dataset /secure/path/receipt-cases.json --output /secure/path/receipt-results.json
```

A dataset has `schemaVersion: 1`, an `id`, `provenance.kind` (`synthetic-smoke`, `authorized-private`, or `authorized-public`), `setupSeconds` (measured or `null`), and a list of cases. Private datasets record an authorization basis. Public datasets record the canonical GitHub repository URL, full commit hash, SPDX license identifier, and attribution URL. Before using public code, check the license and repository-specific policies at the pinned revision; the runner validates provenance fields but cannot establish that a license or policy permits a particular use. Retain applicable copyright and license notices when redistributing source. Each case has a unique ID, a final human label (`violation`, `compliant`, or `ambiguous`), one Receipt rule, repository text fixtures, and a declared change set. Authorized cases must also include two distinct reviewer IDs and their independent labels. If they disagree, a third reviewer ID must be recorded as the adjudicator. Synthetic smoke cases are exempt from this review metadata and can never satisfy the release gate. The fixture paths and sizes are bounded and validated before materialization.

The `review` field for an authorized case has this shape:

```json
{
  "review": {
    "reviewers": [
      { "id": "reviewer-a", "label": "violation" },
      { "id": "reviewer-b", "label": "violation" }
    ],
    "adjudicatedBy": null
  }
}
```

Use stable pseudonymous IDs rather than reviewer names. When labels disagree, set `adjudicatedBy` to a distinct pseudonymous reviewer ID and set the case's top-level `label` to the adjudicated result. The runner checks that agreement matches the final label and that disagreements have an adjudicator; it cannot verify that people actually performed independent reviews. Keep reviewer notes and confidential source identifiers outside the dataset.

Have two reviewers independently label whether the changed code violates the referenced approved rule, then adjudicate disagreements and include the review metadata above. Keep ambiguous cases labeled as such; do not silently drop them. Collect the labeled change set only from repositories and code that the project owner is authorized to process. Record the authorization basis without storing confidential interview notes or unnecessary repository identifiers.

## Metrics and interpretation

The report includes a canonical SHA-256 of the dataset, per-case states, true/false positives and negatives, false-positive/negative rates, precision, recall, abstentions, and per-rule evaluator runtime (mean, p50, p95). Setup time is a separately measured dataset value; it is not inferred by the runner. Runtime excludes checkout, dependency installation, Git collection, and Action startup.

A `cannot-verify` result is an abstention, not a pass. The false-positive rate denominator contains only classified compliant cases; the report therefore includes an abstention rate alongside it. `not-applicable` is treated as no detected violation. Cases marked ambiguous are excluded from the labeled denominator and counted separately.

The release criterion remains unmet until at least 200 classified, non-ambiguous human-labeled cases from authorized repositories produce a false-positive rate below 10%. `cannot-verify` abstentions and ambiguous labels do not count toward the 200 classified cases; abstentions remain visible in the report and are never treated as passes. Suitable licensed public repositories can support early validation, as allowed by the product plan, but they do not demonstrate performance on proprietary customer code. The runner cannot establish data authorization, source-policy compliance, or label quality. Keep benchmark datasets outside the public repository unless the owner separately clears their content and license.

See the [benchmark source review](benchmark-sources.md) for the assessment of existing public datasets and the criteria for selecting source repositories.
