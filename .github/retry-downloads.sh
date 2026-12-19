#!/usr/bin/env bash
# Runs a build, and again (up to 3 times) only if it failed on a download. A compile or test failure fails at once,
# so a flaky test can't pass on a retry. Maven hosts and the plugin portal drop some connections under load.
set -uo pipefail
log=$(mktemp) || exit 1
trap 'rm -f "$log"' EXIT
# Gradle may handle an interrupt and report an ordinary failure instead of 130.
trap 'exit 130' INT
# Gradle's ten attempts with exponential backoff can consume the job before we switch repositories.
set -- "$@" -Dorg.gradle.internal.repository.max.tentatives=3
mirror=2
if [ "${LITESCAPE_MAVEN_MIRROR:-}" = 1 ]; then mirror=1; fi
for attempt in 1 2 3; do
  export LITESCAPE_DOWNLOAD_ATTEMPT="$attempt"
  case $attempt in
    "$mirror") "$@" --init-script .github/maven-mirror.init.gradle ;;
    3) "$@" --refresh-dependencies ;;
    *) "$@" ;;
  esac 2>&1 | tee "$log"
  status=${PIPESTATUS[0]}
  if [ "$status" -eq 0 ]; then
    # The production test is a separate Gradle invocation in the same job.
    if [ "$attempt" -gt 1 ] && [ -n "${GITHUB_ENV:-}" ]; then
      if [ "$attempt" -eq "$mirror" ]; then
        echo 'LITESCAPE_MAVEN_MIRROR=1' >> "$GITHUB_ENV" || exit 1
      else
        echo 'LITESCAPE_MAVEN_MIRROR=0' >> "$GITHUB_ENV" || exit 1
      fi
    fi
    exit 0
  fi
  # The child may receive a signal without the wrapper.
  [ "$status" -lt 128 ] || exit "$status"
  # Wrapper downloads can fail without a heading. Ignore the shader compiler's missing attributes.
  awk '
    /^\* What went wrong:/ { download = 0 }
    { gsub(/Could not find vertex shader attribute/, "") }
    /Could not (resolve|download|GET|HEAD|find) |terminated the handshake|was not found in any of the following sources|Connection reset/ { download = 1 }
    END { exit !download }
  ' "$log" || exit "$status"
  [ "$attempt" -lt 3 ] || break
  echo "::warning::A download failed (attempt $attempt of 3); running the build again in $((attempt * 30)) seconds"
  sleep $((attempt * 30))
done
exit "$status"
