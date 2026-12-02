#!/usr/bin/env bash
# Prints code=false when every path a pull request adds, changes or deletes is on this documentation allow-list.
# Anything else is code, and so is a push, a merge group or a diff git can't read. Needs a checkout with fetch-depth 2.
code=true
if [ "${GITHUB_EVENT_NAME:-}" = pull_request ] && files=$(git diff --no-renames --name-only HEAD^1 HEAD) && [ -n "$files" ] &&
  ! grep -vqE '^([^/]+\.md|\.github/[^/]+\.md|\.github/ISSUE_TEMPLATE/[^/]+|\.agents/.+|docs/.+|LICENSE)$' <<<"$files"; then
  code=false
fi
echo "code=$code"
