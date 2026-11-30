# Public Repository Research Scanner

## Purpose

`receipt scan` creates a reproducible research export of pending rule candidates from a public GitHub repository. It never approves a rule or changes the source repository. The default mode scans a clean local clone without network access. `--fetch` explicitly opts into public GitHub API requests.

## Use

Clone the public repository without making local edits, review its license and repository-specific policies, then scan the checkout:

```sh
receipt scan \
  --root /work/undici \
  --source-url https://github.com/nodejs/undici \
  --license-spdx MIT \
  --confirm-public-license-and-policy \
  --format json \
  --output /secure/undici-scan.json
```

The source URL must match the checkout's `origin`; the working tree must be clean; the requested scan root must be the repository root. Receipt records the full commit hash, license identifier, attribution URL, scanner version, instruction file count, and pending candidates. It scans only tracked supported instruction files from that commit. The JSON contract is published at `schemas/research-scan.v1.schema.json`.

Use `--format csv` for a tabular export. CSV cells that begin like spreadsheet formulas are prefixed with an apostrophe to reduce formula-injection risk. JSON preserves the extracted candidate text exactly and is the canonical research export.

To fetch from GitHub without a local clone, add `--fetch` and omit `--root`:

```sh
receipt scan \
  --fetch \
  --source-url https://github.com/nodejs/undici \
  --license-spdx MIT \
  --confirm-public-license-and-policy
```

Fetch mode uses unauthenticated HTTPS requests only to `api.github.com`, so private repositories and credentials are not used. It records the resolved full commit SHA, checks GitHub's SPDX metadata against the supplied identifier, rejects truncated trees, and downloads only supported tracked instruction blobs. Safety limits are 100,000 tree entries, 50 instruction files, 1 MiB per file, 25 MiB total, and bounded API response bodies. The unauthenticated GitHub API has a low hourly request quota; a scan uses three metadata/tree requests plus one request per supported file. Failures are reported rather than producing partial exports.

## Pull request history export

For research involving actual merged changes, use `scan-history`. It requires `--confirm-public-license-and-policy`, checks the repository's public visibility and GitHub SPDX metadata, and only contacts the unauthenticated public GitHub REST API:

```sh
receipt scan-history \
  --source-url https://github.com/nodejs/undici \
  --license-spdx MIT \
  --confirm-public-license-and-policy \
  --page 1 \
  --limit 5 \
  --format json \
  --output /secure/undici-history.json
```

The export records the default-branch revision used for the scan and each PR's number, URL, merged time, base/head SHAs, changed paths, additions/deletions, and available patches. Agent attribution uses PR author, repository label, branch, structured note, and head commit co-author signals; exports include the evidence and `confirmed`, `probable`, or `unknown` confidence, but no contributor login names. GitHub's closed-PR listing is sorted by last update time, descending, and paged by `--page`; within that page, the scanner keeps up to `--limit` merged PRs. The limit defaults to 5 and cannot exceed 10. Request bodies are capped at 25 MiB total, 8 MiB per response; a PR with more than 100 changed files is rejected instead of partially exported. Patches over 256 KiB and patches GitHub omits are represented as `null`.

This uses GitHub's public [pull request listing](https://docs.github.com/en/rest/pulls/pulls#list-pull-requests) and [pull request files](https://docs.github.com/en/rest/pulls/pulls#list-pull-requests-files) endpoints. GitHub documents public access without authentication and publishes the applicable [REST API rate limits](https://docs.github.com/en/rest/using-the-rest-api/rate-limits-for-the-rest-api). The export records a snapshot timestamp and pinned commits; the PR listing may change between pages as repository activity changes, so archive the export itself when reproducing a research sample.

History exports contain code copied from public PR patches. Keep them private while reviewing license notices, project policies, contributor data implications, and employment/IP constraints; inspect each export before sharing. These exports are research inputs, not adjudicated benchmark labels. They do not establish whether the changed code violates a rule or whether attribution is correct.

## Data and permission boundaries

The operator must verify that the repository is public, identify its SPDX license from the repository's license record, and check project-specific policies at the scanned revision. The confirmation flag records explicit operator intent; it cannot establish legal permission or policy compliance. Local candidate-scan mode does not query GitHub. Fetch mode queries only the public REST API for repository metadata, commit/tree data, and selected blobs. `scan-history` reads closed PR metadata, per-PR file changes, and the PR head commit message. Neither mode creates human labels or establishes Receipt accuracy.

Candidate statements are copied from instruction files and remain unreviewed. Keep exports private until their license, attribution, project-policy, and employment/IP implications are cleared. Do not use Amazon or other confidential code, internal tools, credentials, or private repositories without authorization. Neither scanner output is a substitute for manually adjudicated benchmark cases.
