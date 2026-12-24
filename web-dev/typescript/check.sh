#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/../.."

temp=$(mktemp -d "${TMPDIR:-/tmp}/litescape-ts.XXXXXXXX")
trap 'rm -rf "$temp"' EXIT

for config in tsconfig.json tsconfig.browser.json; do
  npx --yes --package=typescript@7.1.2 tsc -p "web-dev/typescript/$config"
done

outputs=(desktop/bounds.js src/client/resources/web/{clipping,ime,keys,reload,viewpoints}.js website/public/platform.js)
# Erase types without reprinting template literals. Finish every module before updating any shipped file.
node --input-type=module - "$temp" "${outputs[@]}" <<'JS'
import { readFileSync, writeFileSync } from 'node:fs';
import { stripTypeScriptTypes } from 'node:module';
import { basename, join } from 'node:path';

const [temp, ...outputs] = process.argv.slice(2);
for (const output of outputs) {
  const name = basename(output, '.js');
  const source = readFileSync(`web-dev/typescript/${name}.ts`, 'utf8');
  writeFileSync(join(temp, `${name}.js`), stripTypeScriptTypes(source));
}
JS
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
