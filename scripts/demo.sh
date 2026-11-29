#!/usr/bin/env bash
set -euo pipefail

workspace_root="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
demo_dir="$(mktemp -d "${TMPDIR:-/tmp}/receipt-demo.XXXXXX")"
cp -R "$workspace_root/examples/minimal/." "$demo_dir/"

git -C "$demo_dir" init --quiet
git -C "$demo_dir" config user.name "Receipt Demo"
git -C "$demo_dir" config user.email "receipt-demo@example.invalid"
git -C "$demo_dir" add .
git -C "$demo_dir" commit --quiet -m "Clean baseline"

printf '\n// TODO: remove this deliberately introduced violation\n' >> "$demo_dir/src/greeter.ts"
node "$workspace_root/packages/cli/dist/cli.js" check --root "$demo_dir"
printf '\nDemo repository and receipts: %s\n' "$demo_dir"
