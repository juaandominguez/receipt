# GitHub Action

Receipt includes a composite Action at the repository root. It builds the CLI from the Action revision, inspects the checked-out workspace as data, and writes JSON and SARIF receipts to a unique directory under `RUNNER_TEMP`. The check itself needs only the checkout's read token. Commenting is opt-in and needs pull request write permission.

Consume it from a trusted immutable Action commit after checking out the pull request merge ref. Do not use the mutable `./` working-tree Action in a workflow that runs on pull requests: that would execute the pull request's version of the Action. The Action reads the base SHA from the `pull_request` event and fetches only that commit so the receipt covers committed PR changes. Keep the checkout credentials available for this read-only fetch; do not use `pull_request_target`.

```yaml
name: Receipt
on:
  pull_request:
permissions:
  contents: read
  pull-requests: write
concurrency:
  group: receipt-${{ github.event.pull_request.number }}
  cancel-in-progress: false
jobs:
  receipt:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@3d3c42e5aac5ba805825da76410c181273ba90b1 # v7.0.1
        with:
          persist-credentials: true
      - id: receipt
        uses: receipt-owner/receipt@<RECEIPT_ACTION_SHA>
        with:
          gate: config
          comment: true
          upload-artifacts: true
      - name: Show receipt paths
        if: always()
        env:
          RESULT: ${{ steps.receipt.outputs.result }}
          JSON_PATH: ${{ steps.receipt.outputs.receipt-json }}
          SARIF_PATH: ${{ steps.receipt.outputs.receipt-sarif }}
        run: printf 'Receipt result: %s\nJSON: %s\nSARIF: %s\n' "$RESULT" "$JSON_PATH" "$SARIF_PATH"
```

Set `gate` to `warn` or `fail` to override the repository configuration. With `config`, the action honors `receipt.yaml`. The action step fails on error-severity violations in fail mode; in warn mode it succeeds and reports `warning` through its `result` output.

The optional comment path needs `pull-requests: write`. It creates one comment with counts only, then edits that bot-owned comment on later runs. Pagination links are followed only when they stay on the configured GitHub API origin and the exact issue-comment endpoint; lookup stops after 100 pages. For fork pull requests, GitHub gives the workflow a read-only token; Receipt skips the comment and still reports the check and receipt paths. The example serializes runs by pull request to prevent overlapping comment updates.

`upload-artifacts: true` stores both reports for seven days using a pinned upload Action. It defaults to false because JSON and SARIF evidence can contain changed source lines. The output paths are available regardless, so a workflow can also handle report retention itself.

Replace the example owner and SHA with the reviewed Receipt repository and a full immutable commit SHA. For push or manual events, provide `base-sha` explicitly; without a pull request base or supplied SHA, the Action fails instead of reporting a misleading empty check. The Action fetches the base commit using the checkout-provided read token, then runs only the CLI built from the Action revision; it does not execute scripts from the pull request workspace.
