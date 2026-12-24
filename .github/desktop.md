# Reviewed macOS packaging

Hosted packaging is the default. The existing Mac [browser VM](mac/README.md) runs Linux. Neither its result nor an author label can authorize native macOS work. Even a clean environment on the runner would expose the owner's files and GUI to npm and Electron. This route requires explicit review and an isolated, disposable Mac guest.

## Request a check

After the private installation passes its smoke test, review the full PR head and its merge with main, including every build input. Start the owner command from the reviewed private CI checkout during **Mod jar** on attempt one. Substitute the PR number, both full 40-character SHAs and the numeric **Desktop release** run ID. The merge SHA is in the run title.

```sh
./desktop PR REVIEWED_HEAD REVIEWED_MERGE DESKTOP_RUN_ID
```

Keep the terminal open. A separate owner approval status requests time for the guest. It does not represent a test pass. The private runner receives only a digest of staged input. It checks the universal DMG, bundled mod jars and the real packaged app with a fresh profile. Only the controller can report the verified artifact ID after checking the exact private dispatch, successful job, runner and test step.

## Read the result

- **Verify reviewed macOS result** uses code from the base commit in a separate hosted job. Look for the verified merge in its log and the owner's corresponding `litescape/desktop/v1/PR/RUN/1/verified/ARTIFACT_ID` status. The job also succeeds when selecting hosted coverage, so check **Hosted macOS** for the hosted outcome.
- The owner must match the PR, original run, triggering account and latest branch activity. The PR must be open, non-draft, mergeable, from this repository to main, and have unchanged workflows and verifier. A changed head, merge, activity, ambiguous status or different artifact invalidates the receipt.
- Missing approval immediately selects hosted macOS. With approval, the lookup waits up to eight minutes for a result. A busy or unavailable Mac, unsupported dependencies, private failure or missing evidence leaves coverage hosted. Investigate a private failure before merging. A late pass cannot cancel the hosted job.
- For recovery, stop the command and use **Re-run all jobs** for hosted diagnostics. Disable the option by making no further requests. Reruns never request private work. Windows and Linux start after **Mod jar** without waiting for the Mac.

## Rehearse a release

Use **Desktop release → Run workflow** on main. This creates a fresh mod build, Windows and Linux installers and a separate Mac selection check. It cannot enter the publish job. Do not create a tag, draft or release for a rehearsal.

After reviewing the exact main commit, start the owner command during the first **Mod jar** build. Supply the full SHA and version from desktop/package.json. Do this only after the private setup and real offline smoke have passed.

```sh
./desktop-release rehearsal REVIEWED_SHA RUN_ID VERSION
```

Verify the private run, then check **Check for a reviewed release DMG** for the exact commit, mod artifact ID and DMG hash. **Verify the selected Mac installer** must name `reviewed-mac` with that hash. A green rehearsal selecting `desktop-macos-26` confirms hosted recovery only. The publishing job must be skipped.

## Reviewed tags

For an actual release, follow the existing release instructions. Both lightweight version tags must point to the same reviewed commit. During the first desktop tag run use `./desktop-release tag REVIEWED_SHA RUN_ID VERSION`. Never use a PR or rehearsal installer. Without an explicit request, all platforms build on GitHub.

The hosted importer reserves a staging artifact in that exact Actions run. It encrypts a single upload URL to the operator's public certificate. The owner terminal checks the workflow, dependencies, tags or main, private dispatch, mod archive and returned installer. It uploads one ZIP and reports its size, SHA-256 and the DMG SHA-256 under a separate run-specific owner status. The importer verifies both hashes, the sole filename and the live revision before admitting the DMG. Selection and publication each recheck the artifact IDs, authorization and live tag pair. An expired reviewed selection on a partial rerun fails with instructions to rerun all jobs. Only the selected same-run artifact reaches the tag publisher, which rechecks its hash. No Actions runtime token leaves the hosted job.

Missing approval selects hosted packaging immediately. The import uses the Actions Results artifact service. Unsupported storage, API changes, failure or a timeout during the twelve-minute receipt window leave hosted macOS enabled. Investigate the logs and use **Re-run all jobs** for hosted recovery. Stop making owner requests to disable either opt-in. Do not retry a publisher without first checking the release and tap for partial publication.
