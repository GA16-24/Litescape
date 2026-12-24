#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/../.."

output=src/client/resources/web/reload.js
temp=$(mktemp -d "${TMPDIR:-/tmp}/litescape-ts.XXXXXXXX")
trap 'rm -rf "$temp"' EXIT

npx --yes --package=typescript@7.1.2 tsc -p web-dev/typescript --outDir "$temp"
npx --yes @biomejs/biome@2.6.6 format --stdin-file-path="$output" < "$temp/reload.js" > "$temp/formatted.js"

if [[ ${1:-} == --write ]]; then
  cp "$temp/formatted.js" "$output"
elif ! diff -u "$output" "$temp/formatted.js"; then
  echo 'Regenerate reload.js with web-dev/typescript/check.sh --write' >&2
  exit 1
fi
