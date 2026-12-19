# Automatic browser checks

The controller polls GitHub for a new CI run every ten seconds. It handles only first attempts on open, non-draft owner PRs from this repository. It uses the latest GitHub repository activity for the branch, including the GitHub actor ID and exact revision. The author label alone cannot start a VM. A busy lock, an unavailable Mac, a missing signal, changed workflows, browser dependencies or controller code leave the browser work on GitHub.

Each poll looks at the five newest PR runs. A late label or busy lock gets another chance for up to five minutes from workflow creation. The exact hosted web job must be queued or in its first 25 seconds with both browser lookups still ahead. The controller checks this again after fetching the merge. GitHub never waits. A fast installation can still beat the VM.

The private installation keeps a short-lived marker in `attempts/` so each run starts at most one VM. An interrupted failure publication can be retried for five minutes while the same first attempt is current and among those five runs. The start cutoff does not discard a running VM’s result.

The Mac fetches the merge into a temporary bare repository without credentials. It checks the parents and installed definitions, then supplies only that revision’s objects to the VM. The VM has three CPUs, 3 GiB RAM, a read-only Ubuntu Playwright image, temporary memory, no external network and a 140-second timeout. The unprivileged tests have no access to the result console. Neither checks nor checkout run under the Mac account.

The controller rechecks the CI run, PR, merge and push before starting the VM and before posting a commit status. The status on the head is named `litescape/browsers/PR/RUN/1` and contains the merge SHA and branch activity ID. The workflow looks for that exact owner result before installation and again before the browser suites. The required web job revalidates any skip and checks for late failures up to its final lookup, even if both hosted suites passed. Later results remain separate commit statuses. No cancellation, job dispatch, label edit or rerun is needed. All security checks and the existing manual route remain separate.

## Install on the owner’s Apple silicon Mac

Review the exact main commit first. Use Xcode command line tools, jq and Homebrew GitHub CLI signed in as the owner. Only the controller needs GitHub access. Never install files from a PR. From a clean checkout of the reviewed main commit, use a new private directory.

```sh
set -euo pipefail
dir="$HOME/.local/share/litescape-ci/browsers-v1"
mkdir -p "$HOME/.local/share/litescape-ci" "$HOME/.gradle"
mkdir -m 700 "$dir"
git archive HEAD:.github/mac | tar xf - -C "$dir"
git show HEAD:.github/docs-only.sh > "$dir/docs-only.sh"
chmod 700 "$dir/docs-only.sh"
git rev-parse HEAD:.github/workflows/ci.yml HEAD:.github/mac HEAD:.github/docs-only.sh > "$dir/pins"
cd "$dir"
./prepare
/usr/bin/python3 -B test_controller.py
./service start
./service status
```

Preparation verifies the downloads and builds the browser disk in a separate offline VM. Check the service’s last exit code and the next eligible web job for the verified result. A late result may arrive after GitHub starts the suites. Compare the run and attempt before using it. A change to pinned files requires a reviewed reinstall. When updating Playwright, update the package hashes, archive and image together.

## Disable and recover

Run `./service stop` in the installation directory. This disables future starts and unloads the service. For an already issued result, a failure, or evidence that went stale after the browser steps were skipped, use **Re-run all jobs** in public CI for hosted diagnostics. Fix a real failure before merging. A partial rerun cannot reuse an earlier Mac pass. When it inherits hosted browsers from attempt one, the web gate checks again for Mac failures. To resume, run `./service start`. To retire the service, stop it and remove its installation directory and `~/Library/LaunchAgents/org.litescape.browser-ci.plist`. Preserve the shared Gradle lock.
