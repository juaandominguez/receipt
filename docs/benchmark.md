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

The review helper creates a blinded packet for each reviewer, binds it to the exact candidate dataset hash, and merges only completed labels. It strips any pre-existing labels from the packets. If the reviewers disagree, create a third-review packet and adjudicate it before merging:

```sh
pnpm benchmark:review packet --dataset /secure/path/candidates.json --reviewer reviewer-a --output /secure/reviews/a.json
pnpm benchmark:review packet --dataset /secure/path/candidates.json --reviewer reviewer-b --output /secure/reviews/b.json
pnpm benchmark:review adjudication --dataset /secure/path/candidates.json --review-a /secure/reviews/a.json --review-b /secure/reviews/b.json --adjudicator reviewer-c --output /secure/reviews/adjudication.json
# Fill each label in the adjudication packet, then:
pnpm benchmark:review merge --dataset /secure/path/candidates.json --review-a /secure/reviews/a.json --review-b /secure/reviews/b.json --adjudication /secure/reviews/adjudication.json --output /secure/path/labeled.json
```

When both reviewers agree on every case, omit the adjudication step and `--adjudication` option. Use separate reviewer IDs, do not share one reviewer's packet with the other before submission, and keep candidate/review files in access-controlled storage. The helper refuses to overwrite output files and writes them with owner-only permissions. Review packets contain the rule, repository fixtures, and change evidence needed for labeling; do not send them to reviewers who are not authorized to see that source.

## Metrics and interpretation

The report includes a canonical SHA-256 of the dataset, per-case states, true/false positives and negatives, false-positive/negative rates, precision, recall, abstentions, and per-rule evaluator runtime (mean, p50, p95). Setup time is a separately measured dataset value; it is not inferred by the runner. Runtime excludes checkout, dependency installation, Git collection, and Action startup.

A `cannot-verify` result is an abstention, not a pass. The false-positive rate denominator contains only classified compliant cases; the report therefore includes an abstention rate alongside it. `not-applicable` is treated as no detected violation. Cases marked ambiguous are excluded from the labeled denominator and counted separately.

The structural benchmark minimum—at least 200 classified, non-ambiguous human-labeled cases with a false-positive rate below 10%—is met by the Next.js sample only. Playwright and Angular provide smaller, separately reported cross-repository samples. These are sample-level results, not a broad release-quality accuracy claim. `cannot-verify` abstentions and ambiguous labels do not count toward the 200 classified cases; abstentions remain visible in the report and are never treated as passes. Suitable licensed public repositories support early validation but do not demonstrate performance on proprietary customer code. The runner cannot establish data authorization, source-policy compliance, or label quality. Keep benchmark datasets outside the public repository unless their source-content redistribution rights are separately cleared.

## Current benchmark results

The 200-case Next.js `diff-regex` sample had no abstentions and a 0.50% false-positive rate; it had one `violation` case, so its 50% precision and 100% recall are highly sensitive to that single positive. The structural results below are from separate, independently reviewed repository/rule samples. All three use a `forbidden-call` check and are reported separately.

| Repository                               | Classifiable |  TP |  FP |  TN |  FN | Abstentions | FPR | FNR | Precision | Recall |    Setup (s) |
| ---------------------------------------- | -----------: | --: | --: | --: | --: | ----------: | --: | --: | --------: | -----: | -----------: |
| Next.js (`no-deprecated-check-in-tests`) |          248 |  12 |   0 | 236 |   0 |          12 |  0% |  0% |      100% |   100% | Not measured |
| Playwright (`no-regression-test-hooks`)  |           63 |   4 |   0 |  59 |   0 |           0 |  0% |  0% |      100% |   100% |       41.059 |
| Angular (`no-manual-detect-changes`)     |           29 |   5 |   0 |  24 |   0 |           0 |  0% |  0% |      100% |   100% |       14.196 |

The Next.js sample alone meets the 200-case structural minimum. Zero observed errors in purposive samples with 4, 5, and 12 positives do not establish high population recall or broad accuracy. Do not combine repository-specific rates. The results are not evidence of suitability for customer repositories or a general fail-mode merge gate. Labeled datasets and reports remain private and uncommitted. See the [source review](benchmark-sources.md) for hashes, methodology, source policy, reviewer agreement, and limits.

See the [benchmark source review](benchmark-sources.md) for the assessment of existing public datasets and the criteria for selecting source repositories.
