#!/usr/bin/env bash
set -euo pipefail
cd -P "$(dirname "$0")/../.."

temp=$(mktemp -d "${TMPDIR:-/tmp}/litescape-ts.XXXXXXXX")
trap 'rm -rf "$temp"' EXIT

resolve_tool() {
  # shellcheck disable=SC2016 # The inner Bash looks up its argument on the PATH set by npx.
  npx --yes --package="$1" -- bash -c 'type -P "$1"' bash "$2" > "$temp/tool" || {
    code=$?
    cat "$temp/tool" >&2
    return "$code"
  }
  cat "$temp/tool"
}

tsc=$(resolve_tool typescript@7.1.2 tsc)
for config in tsconfig.json tsconfig.browser.json; do
  "$tsc" -p "web-dev/typescript/$config" --strict --listFiles > "$temp/$config.list" || {
    code=$?
    cat "$temp/$config.list" >&2
    exit "$code"
  }
done
cat "$temp"/*.list > "$temp/checked"

outputs=(desktop/{backforward,bounds,chrome,menu,windows}.js src/client/resources/web/{atlas,block-report,clipping,hash,i18n,ime,keys,materials,names,pack,picking,reload,schematic-diff,sections,shapes/palette,translate,view-menu,viewpoints}.js website/count.js website/public/platform.js)
# Erase types without reprinting template literals. Finish every module before updating any shipped file.
node web-dev/typescript/strip.mjs "$temp" "${outputs[@]}"
biome=$(resolve_tool @biomejs/biome@2.6.6 biome)
for output in "${outputs[@]}"; do
  file=${output##*/}
  "$biome" format --stdin-file-path="$output" < "$temp/$file" > "$temp/$file.formatted"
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
