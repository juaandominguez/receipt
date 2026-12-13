# Release Operations

The source repository and landing page are public, but no stable version has been released. This checklist describes the operational path for a signed, attested release after release-specific validation and naming checks are complete. See [first stable release setup](docs/release-setup.md) for owner setup steps and the current gate status.

## Before a release

1. Review the release scope and acceptance criteria in `TASKS.md`.
2. Run `pnpm install --frozen-lockfile`, `pnpm security:audit`, and `pnpm check` on Node.js 22 and 24.
3. Review [CHANGELOG.md](CHANGELOG.md), generated schema artifacts, dependency updates, and benchmark results. Dependency changes must pass GitHub Dependency Review at the configured high severity threshold wherever that feature is available. The repository is public, so GitHub Dependency Review runs on pull requests; the full-workspace `pnpm security:audit` also remains active in CI.
4. Confirm no secrets, customer data, private repository paths, or unsupported claims enter the release.
5. Create and locally verify a signed, annotated `vMAJOR.MINOR.PATCH` Git tag whose version matches `package.json`. The active `Protect signed version tags` ruleset restricts `v*` tag creation, update, and deletion to the repository owner.
6. After that tag is pushed, the release workflow repeats the quality gate on Node.js 22 and 24, creates a source archive and CycloneDX SBOM, verifies SHA-256 checksums, and generates a GitHub artifact attestation. It then attaches only those verified assets and the checksum manifest to a **draft GitHub Release**.
7. Review the draft release and seven-day Actions artifact, verify the checksums and provenance, and publish the draft only after the owner confirms the applicable launch gate remains clear.

The release workflow never publishes a release or package automatically. It creates a draft GitHub Release after the assets are attested, ready for owner review and later manual publication. Before use, configure repository variables `RECEIPT_RELEASE_PUBLIC_KEY` and `RECEIPT_RELEASE_SIGNING_FINGERPRINT` for the GPG release-signing key. The private key remains on the release owner's trusted device. The workflow verifies the tag signature against that exact public-key fingerprint before installing dependencies in the attestation-enabled job. The repository is public, which satisfies the workflow's public-repository attestation condition. Do not push a release tag until release validation and operational review are complete.

Consumers can verify downloaded assets with `sha256sum -c receipt-vVERSION.SHA256SUMS` and verify the source archive with `gh attestation verify receipt-vVERSION.tar.gz -R OWNER/REPOSITORY`. The workflow is tag-triggered and has not yet been exercised on a hosted release runner.

## Local release rehearsal

On 2026-11-30, a temporary clone with a throwaway local annotated `v0.1.0` tag ran the artifact preparation and checksum verification scripts. They produced a source archive, a CycloneDX SBOM with 198 components, and a SHA-256 manifest; the verifier passed. The archive contained 124 files and no private benchmark data, local reports, dependency tree, or build output. This rehearsal verifies local packaging and checksum handling only.

The exact signed-tag verification script from the release workflow was also extracted and run in a disposable clone with a throwaway GPG signing key. It accepted a tag signed by the configured full fingerprint and rejected the same signed tag when given a different, syntactically valid fingerprint. No tag was pushed and no repository variables were changed. This does not verify a hosted runner, GitHub artifact attestation, or a public release.

## Incident response before hosted service

The current CLI has no service, account, or telemetry. Before accepting customer data, define an on-call owner, severity levels, customer notification path, incident log, data-retention controls, backups, recovery objectives, and a tested response exercise. Do not claim availability or response commitments before those controls exist.
