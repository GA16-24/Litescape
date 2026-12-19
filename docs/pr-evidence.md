# Checking PR evidence

Open **PR size** → **PR evidence** for the latest event. Match the summary to the current PR, head SHA and SHA-256 of the exact description. For example, from the public repository, replace 123 with the PR number and run

```sh
gh api repos/GA16-24/Litescape/pulls/123 | node -e '
  const pr = JSON.parse(require("node:fs").readFileSync(0))
  console.log(pr.number, pr.head.sha, require("node:crypto").createHash("sha256").update(pr.body ?? "").digest("hex"))
'
```

The trusted target workflow loads the validator from its own commit. It reads GitHub metadata only. It never checks out the branch or follows attachment links. Check the rendered description and media yourself. Confirm the agreed issue, changed paths and independent review again just before merge.

## Recovery

- Edit the description to correct a failure. Wait for the edit run even if an earlier check is green. An old event cannot validate a new body. For a temporary API error, rerun the latest matching job.
- The job serializes events per head. GitHub may replace a pending run or deliver events out of order. If the latest result is stale or cancelled, edit again. Give PRs sharing a head distinct commits.
- Incomplete file data fails the job. GitHub lists up to 3,000 files. Split larger changes into independently reviewable work. For a missing run check the Actions policy for `pr-size.yml` and avoid SHA-like branch names.

## Main ruleset rollout and rollback

After the workflow reaches main, verify a normal PR and an edited description on the same head. Confirm failures block the check and corrected evidence passes. Check every open main PR for a fresh matching success, including older branches. Coordinate an edit with the author to trigger the new workflow if needed.

In the public repository's **Settings → Rules → Rulesets → main**, add only **PR evidence** from **GitHub Actions** to the existing required checks. Preserve every other context, condition, bypass setting and policy. Compare the saved ruleset with the original and verify GitHub recognizes the required result on an open PR. To roll back, remove only that context, save, and compare again. Do this before renaming or disabling the job. A future merge queue needs separate merge group coverage first.

[GitHub rulesets](https://docs.github.com/en/pull-requests/how-tos/merge-and-close-pull-requests/troubleshooting-required-status-checks) check a commit and source app. They cannot bind a description, PR number or workflow file atomically at merge. Edits can race a merge, and another Actions workflow could use the same name. Check the workflow source and current summary. Hold the merge on a mismatch, duplicate context, missing edit run or unexpected skip.
