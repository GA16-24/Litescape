#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/../.."

temp=$(mktemp -d "${TMPDIR:-/tmp}/litescape-ts.XXXXXXXX")
trap 'rm -rf "$temp"' EXIT

npx --yes --package=typescript@7.1.2 tsc -p web-dev/typescript --outDir "$temp"
for output in desktop/bounds.js src/client/resources/web/{keys,reload}.js; do
  file=${output##*/}
  # tsc removes the blank line between a module's // header and its first JSDoc.
  awk 'NR == 1, $1 != "//" { if (NR > 1 && $1 == "/**") print "" } { print }' "$temp/$file" |
    npx --yes @biomejs/biome@2.6.6 format --stdin-file-path="$output" > "$temp/formatted.js"

  if [[ ${1:-} == --write ]]; then
    cp "$temp/formatted.js" "$output"
  elif ! diff -u "$output" "$temp/formatted.js"; then
    echo "Regenerate $file with web-dev/typescript/check.sh --write" >&2
    exit 1
  fi
done
