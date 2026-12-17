#!/usr/bin/env bash
# Runs a build, and again (up to 3 times) only if it failed on a download. A compile or test failure fails at once,
# so a flaky test can't pass on a retry. Maven hosts and the plugin portal drop some connections under load.
set -uo pipefail
log=$(mktemp) || exit 1
trap 'rm -f "$log"' EXIT
for attempt in 1 2 3; do
  # Change repository on a rate limit, then revalidate cached misses against Central.
  case $attempt in
    1) "$@" ;;
    2) "$@" --init-script .github/maven-mirror.init.gradle ;;
    3) "$@" --refresh-dependencies ;;
  esac 2>&1 | tee "$log"
  status=${PIPESTATUS[0]}
  [ "$status" -eq 0 ] && exit 0
  # Ignore client log messages before Gradle reports the failure. Wrapper downloads can fail before that heading.
  awk '
    /^\* What went wrong:/ { download = 0 }
    /Could not (resolve|download|GET|HEAD|find) |terminated the handshake|was not found in any of the following sources|Connection reset/ { download = 1 }
    END { exit !download }
  ' "$log" || exit "$status"
  [ "$attempt" -lt 3 ] || break
  echo "::warning::A download failed (attempt $attempt of 3); running the build again in $((attempt * 30)) seconds"
  sleep $((attempt * 30))
done
exit "$status"
