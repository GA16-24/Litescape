---

name: issue-to-merge
description: The route every change in this repo takes, from issue to triage to PR to merge. Use when opening an issue, triaging one, starting work on one, filing or babysitting a PR, or merging and closing.
---

# Issue to merge

Every change goes through five steps:

1. Open an issue.
2. The maintainer triages it.
3. File a PR.
4. Babysit the PR until it is ready.
5. The maintainer merges it, which closes the PR and the issue.

Anyone can do steps 1, 3 and 4. Only the maintainer triages and merges. Check which one you are before you start:

```sh
gh api repos/GA16-24/Litescape --jq '.permissions | .admin or .maintain'
```

`true` means you act for the maintainer. `false` means you are a contributor: stop at the end of step 4 and leave the rest to the maintainer. Never label, close or reopen someone else's issue, and never merge, even if the token happens to allow it.

[CONTRIBUTING.md](../../../CONTRIBUTING.md) has the rules for what gets merged. This skill covers the order things happen in.

## 1. Open an issue

Search open and closed issues and PRs first. If one matches, add what you saw there instead of opening a new one.

Use the form that fits: `bug_report.yml` for something broken, `feature_request.yml` for a change. When you create the issue from the CLI, the forms don't run, so copy their sections into the body and add the form's label:

```sh
gh issue create --label bug --title "..." --body-file issue.md
```

A bug report names the Minecraft, Fabric Loader, Litematica and mod versions, the steps, what you expected and what happened. A feature request describes the problem before the solution.

Security problems never go in an issue. Follow [SECURITY.md](../../../SECURITY.md).

## 2. Triage (maintainer only)

Read the issue, reproduce it if you can, and give it one outcome:

| Outcome          | Labels        | Action                                                                                               |
| ---------------- | ------------- | ---------------------------------------------------------------------------------------------------- |
| Accepted bug     | `bug`         | Comment with what you confirmed. Add `help wanted` or `good first issue` if outside PRs are welcome. |
| Accepted feature | `enhancement` | Comment that the feature is agreed and what scope it has. Feature PRs need this comment.             |
| Needs info       | `question`    | Ask for the missing versions, steps or logs.                                                         |
| Duplicate        | `duplicate`   | Link the original and close as not planned.                                                          |
| Out of scope     | `wontfix`     | Quote the CONTRIBUTING rule it breaks and close as not planned.                                      |
| Not a bug        | `invalid`     | Say what is happening instead and close as not planned.                                              |

```sh
gh issue edit <n> --add-label bug --add-label "help wanted"
gh issue comment <n> --body-file triage.md
gh issue close <n> --reason "not planned" --comment "Duplicate of #<m>."
```

An issue with none of these labels and no maintainer comment is untriaged. A form label alone does not mean agreement. Wait for the maintainer to confirm the problem and scope.

## 3. File a PR

Start every change on one agreed issue, including small bug fixes.

Comment on the issue that you are working on it, so two people don't fix the same thing. Then:

1. Branch from an up-to-date `main`. Fix one problem. Add strings, game tests and README bullets the way [Parallel PRs](../../../CONTRIBUTING.md#parallel-prs) says, so your PR doesn't conflict with the others.
2. Run the local checks from CONTRIBUTING.md and fix what they report.
3. Write the description from `.github/pull_request_template.md`. Put `Fixes #<n>` under Scope so the merge closes the issue.
4. Give reproducible steps and observed outcomes. Follow [Show that it works](../../../CONTRIBUTING.md#show-that-it-works) for web and desktop Before | After pairs, the motion, timing or camera declaration and short recording, multiplayer and shader tests.
5. Use a Conventional Commits title. PRs are squash-merged, so the title becomes the commit message.
6. Name the model and harness at the end of the description if an agent wrote any of it.

```sh
gh pr create --base main --title "fix(web): ..." --body-file pr.md --attach before.png --attach after.png
```

Open a real PR, not a draft, so CI and review bots run.

## 4. Babysit the PR

Start review alongside CI. For any visible change at any size, have a reviewer independent of the author [assess the product and UX](../../../CONTRIBUTING.md#independent-review) and record the journey, findings and verdict on the PR. Use a regular reviewer for small PRs and one existing council member for large ones. Recheck affected behavior after fixes.

Stay with the PR until it is ready to merge:

- CI is green. Tell a real failure from a flaky runner before you change code.
- Every review comment has an answer. Check each bot finding against the code before acting on it. Fix the real ones, and reply with a reason before resolving the rest.
- The branch merges cleanly. Rebase on `main` only when GitHub shows a conflict or a check fails because of something on `main`, then wait for green again. Being behind `main` is fine: the ruleset doesn't require an up-to-date branch, and every push restarts the full CI matrix, so rebasing each time `main` moves stops several open PRs from ever merging.
- The PR stays the size of the fix. Put extra cleanup or a second bug in its own PR.
- A large PR has passed a council review (below).

Judge checks by the latest push only, since older runs are stale. Review threads stay open until someone answers or resolves them, whenever they were posted. Don't post "still working on it" comments.

### Council review for large PRs

A workflow labels every PR with its size, counted in changed lines (additions plus deletions). Test files count only when the PR changes nothing else.

The workflow (`pr-size.yml`) runs on `pull_request_target`, which GitHub blocks on public repos unless a repo Actions policy allows it. The policy lives in repo settings, not in the repo, so if labels stop appearing and "PR size" runs end in `startup_failure`, check that the policy still exists: `gh api -H "X-GitHub-Api-Version: 2026-03-10" repos/GA16-24/Litescape/actions/policies`.

| Label      | Changed lines | Council review |
| ---------- | ------------- | -------------- |
| `size:XS`  | 0-9           | no             |
| `size:S`   | 10-29         | no             |
| `size:M`   | 30-99         | no             |
| `size:L`   | 100-499       | yes            |
| `size:XL`  | 500-999       | yes            |
| `size:XXL` | 1,000+        | yes            |

A PR labelled `size:L` or larger does not merge until a council has reviewed it: several reviewers read the whole change independently, each from a different angle (correctness, simplicity and scope, integration and risk), and each scores it out of 10. Count all rounds across revisions. Require every score to reach 9 in the same round. After three rounds without agreement, hold the merge and report findings, fixes and remaining risks for a maintainer decision. Put the final scores in the PR description under `## Council review`.

Agents acting for the maintainer arrange independent council reviews alongside CI. The label can change with a push, so check it again after the last one. A contributor without a council says the PR is ready, and the maintainer runs the review.

Don't split a change into smaller PRs to stay under `size:L`. Split only where each part stands on its own.

A PR that stays red or conflicting for 14 days with no reply gets closed.

Contributors are done here. Once the PR is ready, leave one comment saying so and wait for the maintainer's review. Answer their review the same way as above.

## 5. Merge and close (maintainer only)

For dependency PRs, follow [dependency merges](../../../docs/dependency-merges.md) as well. Require current main even when GitHub permits `BEHIND`. Respect the release freeze. For eligible updates use the one-shot command there in place of the squash command below. Never enroll dependency PRs in persistent auto-merge.

Right before merging, fetch the current head, description and files again. Confirm one agreed issue, scope, reproducible checks and observed results. Inspect both sides of each screenshot pair and play any required recording. Confirm independent product and UX review for visible changes and resolution of blockers. Match the latest trusted PR evidence summary to this PR, head and [description digest](../../../docs/pr-evidence.md). The check only verifies structure. If it is stale, missing or ambiguous, get a fresh result before merging.

Fetch the latest checks and labels:

```sh
git fetch origin
gh pr view <n> --json mergeStateStatus,reviewDecision,statusCheckRollup,labels
```

Merge only when checks are green on the latest commit, the state is `CLEAN` or `BEHIND`, the PR has a `size:*` label, and a PR labelled `size:L` or larger shows a council review with every score at 9 or higher. No size label means the workflow didn't run: fix that first, because without the label the council rule can't apply. If it is `DIRTY`, rebase (or ask the author to), push, and wait for green again. Don't rebase a `BEHIND` branch just before merging.

```sh
gh pr merge <n> --squash --delete-branch
```

The merge closes the PR. Check that the issue closed too. If the PR didn't link it, close it yourself:

```sh
gh issue close <issue> --reason completed --comment "Fixed in #<n>."
```

An agent that takes an issue works on it until the issue is closed. If the issue has a task list, a merged PR ticks every box before the agent stops, even when the brief that started it named fewer items. Shipping part of it and ending with a list of what is still open is not done. Stop early only for a real blocker or a decision that belongs to the maintainer. Then write on the issue what you tried and why you are blocked, and move each remaining box to its own issue so none is left without an owner.

A PR that won't be merged gets closed with the reason, so the author knows why:

```sh
gh pr close <n> --comment "Closing: <reason>, see CONTRIBUTING.md."
```
