#!/usr/bin/env bash
set -euo pipefail
cd -P "$(dirname "$0")/../.."

temp=$(mktemp -d "${TMPDIR:-/tmp}/litescape-ts.XXXXXXXX")
trap 'rm -rf "$temp"' EXIT

for config in tsconfig.json tsconfig.browser.json; do
  npx --yes --package=typescript@7.1.2 tsc -p "web-dev/typescript/$config" --strict --listFiles > "$temp/$config.list" || {
    code=$?
    cat "$temp/$config.list" >&2
    exit "$code"
  }
done
cat "$temp"/*.list > "$temp/checked"

outputs=(desktop/bounds.js src/client/resources/web/{atlas,block-report,clipping,hash,i18n,ime,keys,names,reload,translate,view-menu,viewpoints}.js website/public/platform.js)
# Erase types without reprinting template literals. Finish every module before updating any shipped file.
node web-dev/typescript/strip.mjs "$temp" "${outputs[@]}"
for output in "${outputs[@]}"; do
  file=${output##*/}
  npx --yes @biomejs/biome@2.6.6 format --stdin-file-path="$output" < "$temp/$file" > "$temp/$file.formatted"
done

for output in "${outputs[@]}"; do
  file=${output##*/}
  if [[ ${1:-} == --write ]]; then
    cp "$temp/$file.formatted" "$output"
  elif ! diff -u "$output" "$temp/$file.formatted"; then
    echo "Regenerate $file with web-dev/typescript/check.sh --write" >&2
    exit 1
  fi
done
