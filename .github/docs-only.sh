#!/usr/bin/env bash
# The Mac, CodeQL and Dependency review consume the single code= line. Only portable CI selects game jobs.
scope=full
if [[ ${GITHUB_EVENT_NAME:-} == pull_request ]] && git rev-parse --verify -q HEAD^2 >/dev/null &&
  files=$(git diff --no-renames --name-only HEAD^1 HEAD --) && [[ -n $files ]]; then
  scope=docs
  while IFS= read -r path; do
    if [[ $path =~ ^([^/]+\.md|\.github/[^/]+\.md|\.github/ISSUE_TEMPLATE/[^/]+|\.agents/.+|docs/.+|LICENSE)$ ]]; then
      continue
    fi
    case "$path" in
      desktop/*|website/*|web-dev/*) scope=app ;;
      open-look/README.md|open-look/LICENSE|journeys/README.md) scope=app ;;
      *) scope=full; break ;;
    esac
  done <<< "$files"
fi
if [[ ${1:-} == --scope ]]; then
  echo "scope=$scope"
elif [[ $scope == docs ]]; then
  echo code=false
else
  echo code=true
fi
