#!/usr/bin/env bash
set -euo pipefail

# Each retry needs a fresh directory. Otherwise the plugin appends a suffix to the job correlator.
DEPENDENCY_GRAPH_REPORT_DIR=$(mktemp -d)
trap 'rm -rf "$DEPENDENCY_GRAPH_REPORT_DIR"' EXIT
export DEPENDENCY_GRAPH_REPORT_DIR
./gradlew -Dorg.gradle.configureondemand=false -Dorg.gradle.dependency.verification=off \
  -Dorg.gradle.unsafe.isolated-projects=false -Dorg.gradle.isolated-projects=false \
  :ForceDependencyResolutionPlugin_resolveAllDependencies "$@"

shopt -s dotglob nullglob
files=("$DEPENDENCY_GRAPH_REPORT_DIR"/*)
snapshot="$DEPENDENCY_GRAPH_REPORT_DIR/dependencies-snapshot.json"
if [[ ${#files[@]} != 1 || ${files[0]} != "$snapshot" || ! -f "$snapshot" || -L "$snapshot" ]]; then
  echo 'Expected one Gradle dependency snapshot' >&2
  exit 1
fi

# The plugin combines all release lines into one manifest. Check each line before upload.
keys=()
for properties in versions/*/gradle.properties; do
  version=$(sed -n 's/^litematica_version=//p' "$properties")
  keys+=("maven.modrinth:litematica:${version:?Missing Litematica version}")
done
# The Central mirror adds a repository qualifier to otherwise identical package URLs.
jq -se --arg mirror 'https://maven-central.storage-download.googleapis.com/maven2' --args '
  .[0].manifests["dependencies-snapshot"].resolved as $graph |
  if length == 1 and ($ARGS.positional | length > 0 and all(.[]; $graph[.] != null)) and
     all($graph[]; (.package_url | type == "string" and length > 0) and all(.dependencies[]; $graph[.] != null))
  then .[0] | .manifests["dependencies-snapshot"].resolved[].package_url |= rtrimstr("?repository_url=" + ($mirror | @uri))
  else error("Incomplete dependency graph") end
' "${keys[@]}" < "$snapshot" > "$snapshot.tmp"
mv "$snapshot.tmp" "$snapshot"
echo "snapshot=$snapshot" >> "$GITHUB_OUTPUT"
trap - EXIT
