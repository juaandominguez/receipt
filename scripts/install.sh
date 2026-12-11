#!/usr/bin/env bash
set -euo pipefail

readonly repository="juaandominguez/receipt"
readonly pnpm_version="11.25.0"
version="latest"
release_directory=""

usage() {
  cat <<'USAGE'
Install Receipt from a published GitHub Release.

Usage:
  install.sh [--version latest|vMAJOR.MINOR.PATCH] [--release-dir DIRECTORY]

Requirements:
  Node.js >=22.13.0, npm, curl, tar, and either sha256sum or shasum.

The installer builds Receipt from the verified release source archive. It does not
use sudo or modify shell startup files.
USAGE
}

fail() {
  printf 'Receipt install error: %s\n' "$*" >&2
  exit 1
}

while (($#)); do
  case "$1" in
    --version)
      (($# >= 2)) || fail "--version requires a value."
      version="$2"
      shift 2
      ;;
    --release-dir)
      (($# >= 2)) || fail "--release-dir requires a directory."
      release_directory="$2"
      shift 2
      ;;
    --help|-h)
      usage
      exit 0
      ;;
    *)
      fail "Unknown option: $1"
      ;;
  esac
done

command -v node >/dev/null 2>&1 || fail "Node.js 22.13 or newer is required."
command -v npm >/dev/null 2>&1 || fail "npm is required; install it with Node.js."
command -v curl >/dev/null 2>&1 || fail "curl is required."
command -v tar >/dev/null 2>&1 || fail "tar is required."
command -v sha256sum >/dev/null 2>&1 || command -v shasum >/dev/null 2>&1 || fail "sha256sum or shasum is required."
[[ -n "${HOME:-}" ]] || fail "HOME is not set."
data_home="${XDG_DATA_HOME:-$HOME/.local/share}"
[[ "$data_home" == /* ]] || fail "XDG_DATA_HOME must be an absolute path."

node -e '
  const [major, minor] = process.versions.node.split(".").map(Number);
  if (major < 22 || (major === 22 && minor < 13)) {
    console.error("Receipt requires Node.js 22.13 or newer; found " + process.versions.node);
    process.exit(1);
  }
' || exit 1

if [[ "$version" == "latest" && -n "$release_directory" ]]; then
  fail "--version is required when using --release-dir."
fi

if [[ "$version" == "latest" ]]; then
  version="$(curl --fail --location --silent --show-error --retry 2 \
    -H 'Accept: application/vnd.github+json' \
    -H 'X-GitHub-Api-Version: 2022-11-28' \
    "https://api.github.com/repos/$repository/releases/latest" |
    node -e '
      let input = "";
      process.stdin.setEncoding("utf8");
      process.stdin.on("data", (chunk) => { input += chunk; });
      process.stdin.on("end", () => {
        try {
          const release = JSON.parse(input);
          if (typeof release.tag_name !== "string" || release.draft || release.prerelease) {
            process.exitCode = 1;
            return;
          }
          process.stdout.write(release.tag_name);
        } catch {
          process.exitCode = 1;
        }
      });
    ')" || fail "Could not resolve the latest published release."
fi

if [[ "$version" != v* ]]; then
  version="v$version"
fi
[[ "$version" =~ ^v(0|[1-9][0-9]*)\.(0|[1-9][0-9]*)\.(0|[1-9][0-9]*)(-[0-9A-Za-z.-]+)?$ ]] ||
  fail "Version must be a release tag such as v1.2.3."

archive_name="receipt-$version.tar.gz"
release_url="https://github.com/$repository/releases/download/$version"
data_root="$data_home/receipt"
bin_dir="$HOME/.local/bin"
versions_dir="$data_root/versions"
install_dir="$versions_dir/$version"
lock_dir="$versions_dir/.install-lock-$version"
work_dir="$(mktemp -d "${TMPDIR:-/tmp}/receipt-install.XXXXXXXX")"
staging_dir="$versions_dir/.staging-$version-$$"

cleanup() {
  rm -rf -- "$work_dir"
  if [[ -d "$staging_dir" ]]; then rm -rf -- "$staging_dir"; fi
  if [[ -d "$lock_dir" ]]; then rmdir "$lock_dir" 2>/dev/null || true; fi
}
trap cleanup EXIT
trap 'exit 129' HUP
trap 'exit 130' INT
trap 'exit 143' TERM

mkdir -p "$versions_dir" "$bin_dir"
if [[ -d "$install_dir" ]]; then
  [[ -f "$install_dir/packages/cli/dist/cli.js" ]] || fail "The existing installation is incomplete: $install_dir"
  wrapper_tmp="$bin_dir/.receipt.$$"
  printf '#!/usr/bin/env bash\nexec node %q/packages/cli/dist/cli.js "$@"\n' "$install_dir" > "$wrapper_tmp"
  chmod 755 "$wrapper_tmp"
  mv -f "$wrapper_tmp" "$bin_dir/receipt"
  printf 'Receipt %s is already installed at %s\n' "$version" "$install_dir"
  case ":$PATH:" in
    *":$bin_dir:"*) printf 'Run: receipt --help\n' ;;
    *) printf 'Add %s to PATH, then run: receipt --help\n' "$bin_dir" ;;
  esac
  exit 0
fi
mkdir "$lock_dir" 2>/dev/null || fail "Another installer is already installing $version."

checksums="$work_dir/receipt-$version.SHA256SUMS"
archive="$work_dir/$archive_name"
if [[ -n "$release_directory" ]]; then
  [[ -d "$release_directory" ]] || fail "Release directory does not exist: $release_directory"
  release_directory="$(cd "$release_directory" && pwd -P)"
  [[ -f "$release_directory/receipt-$version.SHA256SUMS" && -f "$release_directory/$archive_name" ]] ||
    fail "Release directory must contain receipt-$version.SHA256SUMS and $archive_name."
  cp "$release_directory/receipt-$version.SHA256SUMS" "$checksums"
  cp "$release_directory/$archive_name" "$archive"
else
  curl --fail --location --silent --show-error --retry 2 "$release_url/receipt-$version.SHA256SUMS" -o "$checksums"
  curl --fail --location --silent --show-error --retry 2 "$release_url/$archive_name" -o "$archive"
fi

expected_hash=""
hash_count=0
while read -r hash filename; do
  if [[ "$filename" == "$archive_name" ]]; then
    expected_hash="$hash"
    hash_count=$((hash_count + 1))
  fi
done < "$checksums"
[[ "$hash_count" -eq 1 && "$expected_hash" =~ ^[[:xdigit:]]{64}$ ]] ||
  fail "The release checksum manifest has no unique SHA-256 entry for $archive_name."

if command -v sha256sum >/dev/null 2>&1; then
  actual_hash="$(sha256sum "$archive" | awk '{print $1}')"
else
  actual_hash="$(shasum -a 256 "$archive" | awk '{print $1}')"
fi
actual_hash="$(printf '%s' "$actual_hash" | tr '[:upper:]' '[:lower:]')"
expected_hash="$(printf '%s' "$expected_hash" | tr '[:upper:]' '[:lower:]')"
[[ "$actual_hash" == "$expected_hash" ]] || fail "SHA-256 verification failed for $archive_name."

mkdir "$staging_dir"
prefix="receipt-$version/"
while IFS= read -r entry; do
  [[ "$entry" == "$prefix"* ]] || fail "Unexpected path in release archive."
  [[ "$entry" != /* ]] || fail "Absolute path in release archive."
  case "/$entry/" in
    *"/../"*) fail "Parent path in release archive." ;;
  esac
done < <(tar -tzf "$archive")

tar -xzf "$archive" --strip-components=1 -C "$staging_dir"
(
  cd "$staging_dir"
  npm exec --yes --package="pnpm@$pnpm_version" -- pnpm install --frozen-lockfile
  npm exec --yes --package="pnpm@$pnpm_version" -- pnpm build
)

[[ -f "$staging_dir/packages/cli/dist/cli.js" ]] || fail "The CLI build did not produce its entry point."
mv "$staging_dir" "$install_dir"

wrapper_tmp="$bin_dir/.receipt.$$"
printf '#!/usr/bin/env bash\nexec node %q/packages/cli/dist/cli.js "$@"\n' "$install_dir" > "$wrapper_tmp"
chmod 755 "$wrapper_tmp"
mv -f "$wrapper_tmp" "$bin_dir/receipt"

printf 'Installed Receipt %s at %s\n' "$version" "$install_dir"
case ":$PATH:" in
  *":$bin_dir:"*) printf 'Run: receipt --help\n' ;;
  *) printf 'Add %s to PATH, then run: receipt --help\n' "$bin_dir" ;;
esac
