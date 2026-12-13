# First stable release setup

Receipt’s source and landing page are public as an early prototype. This guide prepares the signed,
attested draft-release path. It does not publish a stable release.

## Repository controls

The `main` branch requires a pull request and all five CI checks. The active `Protect signed version
tags` ruleset targets `v*` tags and restricts creation, update, and deletion to the repository owner.
Do not push a release tag until the validation, name, and support gates in `TASKS.md` are clear.

## Configure the public verification key

The workflow verifies a signed annotated tag against a public GPG key and full fingerprint. The
private signing key stays under the release owner’s control and is never uploaded to GitHub or
committed to the repository.

1. On the release owner’s trusted machine, create or select a signing-capable GPG key. Keep the
   private key protected and retain a backup according to the owner’s key-management practice.
2. List the full fingerprint and export only the public key:

   ```sh
   gpg --list-secret-keys --keyid-format long
   gpg --armor --export FULL_FINGERPRINT > receipt-release-public.asc
   ```

3. Set the two repository Actions variables:

   ```sh
   gh variable set RECEIPT_RELEASE_PUBLIC_KEY < receipt-release-public.asc
   gh variable set RECEIPT_RELEASE_SIGNING_FINGERPRINT --body "FULL_FINGERPRINT"
   ```

   These values are public verification material, not secrets. Never set the private key as a
   variable or secret.

4. Check that the names exist without printing the key material:

   ```sh
   gh variable list
   ```

## Local preflight and signed tag

After release validation and naming review clear, update `CHANGELOG.md` and the package version,
then run the complete checks on Node.js 22 and 24. Prepare the archive, SBOM, and checksums locally:

```sh
pnpm install --frozen-lockfile
pnpm security:audit
pnpm check
pnpm release:prepare
pnpm release:verify
```

Create a signed annotated tag whose version matches the workspace version, then push it only when
the release gate is explicitly ready:

```sh
git tag -s vX.Y.Z -u FULL_FINGERPRINT -m "Receipt vX.Y.Z"
git verify-tag vX.Y.Z
git push origin vX.Y.Z
```

The hosted workflow repeats the quality gate, verifies the signer and tagged commit, creates and
attests a source archive and CycloneDX SBOM, verifies checksums, and opens a **draft** GitHub Release.
The workflow does not publish that draft. Review the run, checksums, attestation, and assets before
manually publishing any release.

## Current outstanding gates

- Configure and verify the two public-key variables.
- Expand validation with more positive and failure-mode cases; unfamiliar-operator setup observations remain pending. Three structural repositories have completed independent review, but only the Next.js sample meets the 200-case minimum and positive counts remain small.
- Run the structured visitor test and obtain the external CI and written pricing evidence listed in
  `docs/mvp-validation-plan.md`.
- Finish the Receipt name and domain review.
- Confirm support and vulnerability-response ownership for a stable release.

The current `v0.1.0` version and already-public repository are not evidence that a stable product
release is ready.
