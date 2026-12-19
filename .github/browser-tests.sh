#!/usr/bin/env bash
# Each worker has a process group so cancelling the check also stops its display and browsers.
set -euo pipefail
set -m
stop() {
  trap - INT TERM
  for group in $(jobs -pr); do kill -TERM -- "-$group" 2>/dev/null || true; done
  wait
  exit 130
}
trap 'stop' INT TERM

# Leave each engine's verdict intact for CI health. Identify interleaved diagnostics by worker.
worker() {
  set +m
  local label=$1
  shift
  xvfb-run "$@" 2>&1 | python3 -I "$(dirname "$0")/browser-output.py" "$label"
}
worker firefox -a node "$1" firefox &
firefox=$!
worker chromium+webkit -n 90 node "$1" chromium webkit &
others=$!
status=0
wait "$firefox" || status=$?
wait "$others" || status=$?
if (( status )); then exit "$status"; fi
