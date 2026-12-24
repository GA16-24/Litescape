# Merging dependency updates

Use the [normal merge checks](../.agents/skills/issue-to-merge/SKILL.md#5-merge-and-close-maintainer-only) for every update, including the issue agreement, latest trusted [evidence summary](pr-evidence.md), independent UX review where applicable and council for size L or larger. For dependencies only, also require current main and an open release window. Never leave native auto-merge armed. It can survive a change to the reviewed head.

## Release operator

Before preparing a release, pause dependency operators and let any in-flight squash finish. In the trusted repository run

```sh
gh variable set DEPENDENCY_FREEZE --body preparing
gh api --paginate 'repos/GA16-24/Litescape/pulls?state=open&per_page=100' --jq '.[] | select(.auto_merge) | [.number, .title]'
```

Inspect every listed PR, including manually opened updates. For each dependency PR run `gh pr merge NUMBER --disable-auto`. Repeat the listing and verify none remain armed before proceeding. Hold on any error. The variable gates the command below. GitHub itself ignores it, so keep manual merges paused too.

Only the release operator runs `gh variable delete DEPENDENCY_FREEZE` after public release, Homebrew update and website follow-up on main. Announce the handoff. Refresh and review each update again.

## Maintainer or agent acting for the maintainer

1. Confirm the release handoff and absence of `DEPENDENCY_FREEZE`. Serialize merges with other maintainers. Update stale branches first (ask Dependabot to rebase). Wait for fresh checks on the current merge. Restart review after any push.
2. Read the entire diff, upstream release notes and advisories. Expedite security fixes through independent review. If security impact is unknown, stop automatic processing. The command can only catch explicit security markers.
3. Keep Electron, electron-builder, Minecraft and mod libraries, rendering and shaders, major versions, mixed or unknown changes and everything outside the cases below on the normal reviewed path. Require independent review for runtime, build infrastructure and security changes. Check current main and the freeze again before a manual squash.
4. For a single same-repository, GitHub-verified Dependabot commit under 100 lines, use the command below from a trusted main checkout with Node 24 and authenticated GitHub CLI. Never run scripts from the PR with maintainer credentials.

| Mode         | Eligible update                                                                                                                                                                                                                                        |
| ------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `--routine`  | Exact allowlist only. Formatter and linter patches or minors, test-only patches. Require the full evidence template.                                                                                                                                   |
| `--reviewed` | One Gradle wrapper distribution patch or one Action patch with its matching lock update. Have an independent agent inspect the exact commit, including the upstream pin, permissions and lockfile. Record the verdict, SHA and agreed issue on the PR. |

The allowlist is empty. Desktop dev dependencies ship or package the app. Playwright Core is also pinned with the browser image in `.github/mac/prepare`. Biome setup is an Action. Review any future allowlist addition with its manifest and lockfile tests.

After all gates pass, take the full head and description digest from the latest successful trusted PR evidence summary. Supply the agreed issue number, including for generated Dependabot descriptions. Keep closing references out of the title. Any closing reference in the description requires the full template. For `--reviewed`, the owner or agent acting for the owner records the independent verdict in a PR conversation comment. Only after a passing verdict, post a separate approval comment containing exactly the line below with the placeholders replaced. The latest owner comment among the last 30 must match, remain visible and have no edits. To withdraw approval post a new owner comment explaining the hold and leave it in place. Recheck all gates before approving again.

```text
Approved dependency #ISSUE at HEAD, description DESCRIPTION_SHA256
```

Invoking the command attests to these checks and the applicable review. There is no dry run.

```sh
node .github/merge-dependency.mjs --reviewed PR HEAD DESCRIPTION_SHA256 ISSUE
```

This immediately requests one squash pinned to HEAD. A refusal means stop and investigate. The command expects one result for each of the nine required checks. An edited description can leave duplicate evidence results. Follow [evidence recovery](pr-evidence.md#recovery) and hold while the result is ambiguous. GitHub checks the head atomically, while base, freeze, evidence and review can race the last read. Keep the merge window exclusive. Verify the squash, issue closure and task list, then clean up the branch and watch as usual.
