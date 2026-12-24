# Reviewed macOS packaging on PRs

Hosted packaging is the default. The existing Mac [browser VM](mac/README.md) runs Linux. Neither its result nor an author label can authorize native macOS work. Even a clean environment on the runner would expose the owner's files and GUI to npm and Electron. This route requires explicit review and an isolated, disposable Mac guest.

## Request a check

After the private installation passes its smoke test, review the full PR head and its merge with main, including every build input. Start the owner command from the reviewed private CI checkout during **Mod jar** on attempt one. Substitute the PR number, both full 40-character SHAs and the numeric **Desktop release** run ID. The merge SHA is in the run title.

```sh
./desktop PR REVIEWED_HEAD REVIEWED_MERGE DESKTOP_RUN_ID
```

Keep the terminal open. A separate owner approval status requests time for the guest. It does not represent a test pass. The private runner receives only a digest of staged input. It checks the universal DMG, bundled mod jars and the real packaged app with a fresh profile. Only the controller can report the verified artifact ID after checking the exact private dispatch, successful job, runner and test step.

## Read the result

- **Verify reviewed macOS result** uses code from the base commit in a separate hosted job. Look for the verified merge in its log and the owner's corresponding `litescape/desktop/v1/PR/RUN/1/verified/ARTIFACT_ID` status. The job also succeeds when selecting hosted coverage, so check **PR build (macos-26)** for the hosted outcome.
- The owner must match the PR, original run, triggering account and latest branch activity. The PR must be open, non-draft, mergeable, from this repository to main, and have unchanged workflows and verifier. A changed head, merge, activity, ambiguous status or different artifact invalidates the receipt.
- Missing approval immediately selects hosted macOS. With approval, the lookup waits up to eight minutes for a result. A busy or unavailable Mac, unsupported dependencies, private failure or missing evidence leaves coverage hosted. Investigate a private failure before merging. A late pass cannot cancel the hosted job.
- For recovery, stop the command and use **Re-run all jobs** for hosted diagnostics. Disable the option by making no further requests. Reruns never request private work. Windows and Linux start after **Mod jar** without waiting for the Mac.

Tags build the entire matrix on GitHub and publish only artifacts from that tag run. Private work produces no installers for publication. It cannot clear a queued hosted job from an earlier run.
