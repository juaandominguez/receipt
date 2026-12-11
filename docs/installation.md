# Install Receipt

## Simple installation after release publication

The release pipeline creates a **draft** GitHub Release only after signed-tag verification,
the full Linux/macOS and Node 22/24 quality matrix, checksum verification, and artifact
attestation pass. The owner must review and publish that draft after the launch gates clear.
Until then, these installer commands cannot download a version; use the private source-checkout
instructions below.

### macOS and Linux

```sh
curl -fsSL https://raw.githubusercontent.com/juaandominguez/receipt/main/scripts/install.sh | bash
```

This installs the latest published stable release. To pin both the installer and product
version, use a release tag:

```sh
curl -fsSL https://raw.githubusercontent.com/juaandominguez/receipt/v0.2.0/scripts/install.sh | bash -s -- --version v0.2.0
```

Maintainers and CI can install from prepared local release assets with
`scripts/install.sh --version v0.2.0 --release-dir ./release`. The directory must contain the versioned source archive and its `receipt-v0.2.0.SHA256SUMS` manifest. This skips the GitHub asset download; package dependencies are still fetched if they are not cached.

Requirements are Node.js 22.13 or newer, npm, curl, tar, and sha256sum or shasum.
The script verifies the downloaded source archive against the release's SHA-256 manifest,
builds Receipt locally with the workspace-pinned pnpm version, and installs it under
~/.local/share/receipt. It creates a launcher in ~/.local/bin, does not use sudo, and
does not edit shell startup files. Add ~/.local/bin to PATH if it is not already there.

### Windows PowerShell

```powershell
irm https://raw.githubusercontent.com/juaandominguez/receipt/main/scripts/install.ps1 | iex
```

This installs the latest published stable release. To pin the version, set the environment
variable before running the installer:

```powershell
$env:RECEIPT_VERSION = 'v0.2.0'
irm https://raw.githubusercontent.com/juaandominguez/receipt/v0.2.0/scripts/install.ps1 | iex
```

For prepared local release assets, run
`./scripts/install.ps1 -Version v0.2.0 -ReleaseDirectory ./release` from the source checkout.
The directory must contain the versioned source archive and its `receipt-v0.2.0.SHA256SUMS` manifest. This skips the GitHub asset download; package dependencies are still fetched if they are not cached.

Requirements are Node.js 22.13 or newer, npm, Windows PowerShell 5.1 or PowerShell 7, and
tar.exe. The script verifies the source archive, builds it locally, installs under
%LOCALAPPDATA%\Receipt, and adds its launcher directory to the current user's PATH.
Open a new terminal after installation.

Both installers keep versioned source builds so changing versions does not overwrite an
existing installation. The checksum manifest is served from the same GitHub Release as the
archive; it protects against transfer corruption but is not an independent trust root. For
provenance verification after downloading a public release, install the GitHub CLI and run:

```sh
gh attestation verify receipt-v0.2.0.tar.gz -R juaandominguez/receipt
```

To remove Receipt, delete ~/.local/share/receipt and ~/.local/bin/receipt on macOS/Linux.
On Windows, remove %LOCALAPPDATA%\Receipt and remove its bin entry from the user PATH.
