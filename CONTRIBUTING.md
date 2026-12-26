# Contributing

Litescape is a small project with one maintainer. Reviewing a PR takes more time than writing one, so this guide exists to make your PR quick to review and likely to merge.

Agree on one problem, show what changed and use the PR template.

## Before you open a PR

- **Search first.** Check open and closed issues and PRs. If one already covers your problem, test it and comment with what you saw. That helps more than a second PR.
- **Agree on the issue first.** Before starting any PR, including a small fix, wait for the maintainer to confirm the problem and scope on the issue.
- **Bugs go in issues.** Include the Minecraft, Fabric Loader, Litematica and mod versions, what you did, what you expected and what happened. Logs help.
- **Features start as an issue.** Describe the problem you want solved before writing code. A feature PR without an issue the maintainer agreed to will be closed.
- **Security problems are private.** Follow [SECURITY.md](SECURITY.md). Do not open a public issue or PR.

## What gets merged

Welcome:

- Fixes for crashes, regressions, wrong rendering, wrong build progress and performance problems.
- Fixes for shader packs that the README lists as tested, or that fail in a way the Shaders tab doesn't report.
- Small doc fixes.
- Features the maintainer agreed to in an issue.

Closed without review:

- Features, redesigns and new settings with no agreed issue.
- Refactors, renames and formatting changes that don't fix anything.
- Support for other mod loaders, or for a Minecraft version Litematica doesn't release for.
- Changes that let the web server listen beyond `127.0.0.1`, or that loosen the `Host`/`Origin` checks or the server's access rules. The one exception is phone access ([#163](https://github.com/GA16-24/Litescape/issues/163)): off until the player turns it on, read-only, and paired by secret. Changes to it follow the threat model in that issue.

## Rules for a PR

### One problem per PR

Use the [PR template](.github/pull_request_template.md). Put `Fixes #123` on its own line under Scope with the agreed issue number. Explain the problem and why each part of the change belongs in this PR. Include the game test and README updates the change needs. Cleanup and unrelated fixes get their own issues.

### Show that it works

Give reproducible steps, relevant versions and the result you expected. Complete the template lines with what you did and what actually happened, for example

```text
Tried: On the cottage fixture, I changed the layer from 3 to 4 and back.
Observed: The four windows disappeared at layer 3 and reappeared at layer 4.
Motion, timing or camera: no
```

- For any change under `src/client/resources/web/` or `desktop/`, including a move out of either directory, show the same state and viewport on `main` and your branch. Copy the template table out of its comment and keep a **Before | After** pair for each affected surface. Use distinct GitHub uploads in Markdown image cells.
- Answer the motion, timing or camera question for every PR. If yes, add a short recording showing the interaction. Put `Recording: ` and the GitHub attachment URL on one line.
- Test multiplayer changes on a dedicated server with at least two clients or explain why you couldn't. For shaders, name the packs you tried.

Upload media to the PR. Keep it out of git. If a fixture misses the state, extend the game test. Describe any remaining gaps for the maintainer to resolve before merge.

#### Viewer captures from two worktrees

Choose one game test recording that works with both revisions. Look for `state-3.json` in `versions/26.3/build/run/clientGameTest/litweb-fixtures`. In both terminals, set `fixtures='/absolute/path/to/litweb-fixtures'` using that same directory. Start each server from its own checkout.

- **Before** on `main` — `node web-dev/serve.mjs 18194 "$fixtures"`
- **After** on your branch — `node web-dev/serve.mjs 18195 "$fixtures"`

Use the URL each process prints after it starts. If a port is busy, leave its listener alone and retry that command on another unused port. Match the viewer state, browser settings and viewport across the two URLs. Stop your servers with Ctrl+C when done.

### Independent review

For every visible change, even a one-line fix outside those directories, an independent reviewer checks the player journey during normal review. Compare the captures and try the interaction. Can players find the action, understand the result and recover from a mistake? Record what you tried, the product and UX verdict and any blockers on the PR. Resolve blockers and recheck affected behavior before merge. Start alongside CI. For large PRs, one member of the existing council covers this review.

### PR evidence check

**PR evidence** checks the template, one open issue and changed paths on open, push, reopen and edit. Keep the headings and complete each field on its own line. Changes entirely outside the two named directories need no screenshots. A declared motion, timing or camera change anywhere needs a recording. Edit the description to fix omissions. That runs the check without repeating the build or changing labels.

A same-repository Dependabot PR may keep its generated description for a single GitHub-verified bot commit on a `dependabot/` branch touching only Gradle configuration, the wrapper or Actions workflows and their lockfile. Confirm it really is a dependency update and record the agreed issue in review. For any other scope, including `desktop/` manifests, or for a motion change, a maintainer must complete the template before merge.

Review the latest **PR size** workflow summary before merging. Confirm the PR number, head and description digest, inspect the rendered evidence and check the issue is still agreed and open. The check cannot tell whether a recording is playable, whether motion was declared truthfully or whether the results match the change. See [recovery and rollout](docs/pr-evidence.md) for stale or missing results.

### Keep it passing and mergeable

CI must be green. Run the same checks locally before you push (see [Local checks](#local-checks)). Rebase on `main` when your PR conflicts. A PR that stays red or conflicting for 14 days with no reply gets closed.

Dependency PRs must also pass CI against current main. Follow [dependency merges](docs/dependency-merges.md) for the release freeze, review requirements and one-shot squash command. Release operators set the freeze and remove outstanding dependency auto-merge requests before release preparation.

### Title and commits

Use a [Conventional Commits](https://www.conventionalcommits.org/) title in plain language. PRs are squash-merged, so the title becomes the commit message.

```text
fix(web): ghost blocks no longer flicker when slicing layers
fix(server): shared schematics keep their access list after a restart
docs: explain the region-read setting
```

Common types are `fix`, `feat`, `perf`, `docs`, `test`, `ci` and `chore`. Scopes are `client`, `server`, `web`, `shaders` and `gametest`.

### AI-assisted PRs

AI tools are fine. You are still the author: read every line, run the checks and answer review questions yourself. Name the model and harness at the end of the PR description. PRs that look like unreviewed agent output (made-up evidence, unrelated edits, no replies to review) get closed.

## Local checks

You need JDK 25 and Node 24. Gradle downloads JDK 21 for the 1.21.x tests if you don't have it. CI runs these on every PR, once per Minecraft version:

```sh
# Build with all javac lints as errors, like CI
./gradlew build compileGametestJava --init-script .github/ci.init.gradle --warning-mode=fail

# Run the end-to-end test with the release jar in a real Minecraft client, and boot a dedicated server with it.
# Configure only the project that owns this Minecraft version. CI runs every test.<version> entry.
./gradlew :26.3:productionTest -Ptest_minecraft=26.3 --configure-on-demand --init-script .github/ci.init.gradle --warning-mode=fail

# Web app: lint, format, import order (warnings fail), strict types and shipped JS, then unit tests
npx @biomejs/biome@2.6.6 ci --error-on-warnings .
web-dev/typescript/check.sh
node --test 'web-dev/*.test.mjs' 'desktop/*.test.mjs' 'open-look/*.test.mjs' '.github/*.test.mjs'

# Comments in .js, .mjs, .java and .css: four lines at most, no section dividers, no commented-out code
node .github/comments.mjs
```

`npx @biomejs/biome@2.6.6 check --write .` fixes most Biome findings for you.

For another Minecraft version, find its `test.<version>` entry in `versions/*/gradle.properties`. Use the folder name in the task and the exact Minecraft version in `-Ptest_minecraft`. For example, `test.1.21.7` lives in `versions/1.21.6/`, so use `:1.21.6:productionTest -Ptest_minecraft=1.21.7`. A mismatched project can finish successfully without running either test.

A docs-only PR, one that changes nothing but markdown at the root or in `.github/`, files in `.github/ISSUE_TEMPLATE/`, `.agents/` or `docs/`, and `LICENSE`, skips the Minecraft builds and game tests, the Stonecutter switch, dependency review, the browser export test and the CodeQL Java analysis. `.github/docs-only.sh` holds the list. The secret scan, workflow lint, Biome, Node tests and comment check still run.

Hosted PRs changing only `desktop/`, `website/` or `web-dev/` and optional documentation skip the Minecraft matrix and Stonecutter. The same rule covers `open-look/README.md`, `open-look/LICENSE` and `journeys/README.md`, alone or with those app changes. Other files in `open-look/` and `journeys/` keep the full matrix. Browser tests, security checks and applicable desktop builds still run. The viewer under `src/client/resources/web/` ships inside the mod, so it keeps the full matrix. A move checks both paths. Missing or empty diffs, unrecognized paths, main and merge groups get full coverage.

For the web dev server, shader dev server and fixtures, see the Development section of the [README](README.md#development). You can work on the web viewer without starting Minecraft.

### Where PR checks run

Every PR starts on GitHub-hosted CI. PR size checks the PR author's GitHub account ID on open, push and reopen.
All PRs by GA16-24 get `vouch:trusted`, including forks and workflow changes. Other authors get `vouch:untrusted`.
These labels identify the author only. They say nothing about who pushed the latest commit or whether it passed review.

On a same-repository PR to main, a private Mac mini can run the two Playwright suites automatically.
It checks the owner’s account ID on the PR, CI run and latest push to that branch, the current merge and the installed CI definitions.
The Mac runs the merge as an unprivileged user in a disposable offline Linux VM. The guest sees no host folders or credentials.
CI checks for the owner’s exact result before and after installing browsers. It never waits for the Mac.
If the result is missing or uncertain, the tests run on GitHub. A Mac failure reported by the final check fails CI. Later failures remain visible as commit statuses.
Docs-only changes skip the browsers. Reruns use hosted browsers unless the owner explicitly requests the manual route.
See [Mac browser checks](.github/mac/README.md) for setup, recovery and shutdown.

After reviewing the exact head, the owner can move the Minecraft matrix, Stonecutter, web tests, secret scan and workflow checks to a private Mac.
Wait for PR size to finish. On the Mac, run `./vouch PR_NUMBER FULL_REVIEWED_SHA` from the private CI checkout.
The command leaves CI hosted if the merge or workflow definitions changed. Otherwise it marks the request with `vouch:local`,
cancels the portable hosted workflow and checks that merge on the Mac. Keep the terminal open until it finishes.
Only after the private checks pass does the command publish a result for the exact PR, head, merge, request and CI rerun.
The rerun verifies the owner, active request and result before reporting the four required checks. Strict TypeScript and the generated JavaScript comparison run on GitHub for both routes. No label can start a Mac run.

A push or reopen requires a new local request. To withdraw one, run `./revoke PR_NUMBER` and rerun all jobs in CI for hosted verification.
Revocation keeps the author label. Reapplying a label cannot restore an old result.

The three CodeQL analyses and Dependency review remain required on GitHub. They use the public repository's code scanning and dependency graph integrations. PRs touching desktop packaging keep their platform builds. For macOS only, the owner can [request an isolated check of a reviewed merge](.github/desktop.md) during the first mod build. Missing or uncertain results run hosted. Reviewed desktop tags can use a separate [same-run DMG import](.github/desktop.md#reviewed-tags) after a nonpublishing rehearsal. All other builds stay hosted. Main and merge queues always run hosted CI.

## Project conventions

- The mod is one jar for client and server, built once per Litematica release line from the folders in `versions/`. `src/` is written for the newest Minecraft version. Code that differs on older versions goes in [Stonecutter](https://stonecutter.kikugie.dev/) comments (`//? if <1.21.5 {`), and `./gradlew build` compiles every version. A new Minecraft version gets a `versions/<line>/gradle.properties` with a `test.<version>` line for each version it covers, an entry in `settings.gradle`, and a rerun of `node .github/minecraft-advisories.mjs`, which lists the advisories in that Minecraft's own libraries for Dependency review. Its new blocks need textures in the [open look](open-look/README.md#adding-a-minecraft-version).
- Default to no comment. Write one only for something the code can't show and a reader would break without: a security check, a race, a Minecraft, OS or browser quirk, or an invariant another file relies on. Keep it to one line where you can and four at most, counting the `/**` and `*/` lines. Don't describe the fix you just made or record history; git has that.
- Code in `src/main` runs on both sides, so it can't touch client classes. Client-only code goes in `src/client`.
- The web app is plain ES modules with no build step. Don't add a bundler, framework or npm dependency to the app. `vendor/` holds third-party code and is excluded from Biome. Don't edit it.
- Edit the TypeScript sources in `web-dev/typescript/` for `desktop/backforward.js`, `desktop/bounds.js`, `desktop/chrome.js`, `desktop/menu.js`, `desktop/windows.js`, `website/count.js`, `website/public/platform.js` and the viewer's `atlas.js`, `block-report.js`, `clipping.js`, `hash.js`, `i18n.js`, `ime.js`, `keys.js`, `materials.js`, `names.js`, `pack.js`, `picking.js`, `reload.js`, `sections.js`, `shapes/palette.js`, `translate.js`, `view-menu.js` and `viewpoints.js`. Run `web-dev/typescript/check.sh --write` and commit the corresponding JavaScript alongside its source. For development and CI only, the script checks erasable syntax with pinned TypeScript, strips types with Node 24 and formats with pinned Biome. Both modes require every generated module to come from a source checked by the compiler. Without `--write` it compares each generated file with the shipped JS.
- Keep the viewer's relative `.js` paths. Offline export follows single-quoted static imports and literal `newWorker('…')` calls and strips line-leading `export ` from workers.
- New Gradle dependencies need a reason in the PR. Dependency review fails on any known vulnerability.
- Server reads must only touch chunks that are already loaded. Never load or generate terrain on behalf of a request. The only exception for saved data is [#516](https://github.com/GA16-24/Litescape/issues/516). An autonomous, explicitly authorized live observation may also read already saved FULL chunks within the approved placement, without tickets, ticking or generation.
- `README.md` is also the [Modrinth page](https://modrinth.com/mod/litescape). Every merge that changes it or `src/main/resources/assets/litweb/icon.png` pushes both there (`.github/workflows/modrinth.yml`), so write the README for players and link to repo files with relative paths.

## Reading the hosted-links count

The site's [/links](https://litescapemc.pages.dev/links) page asks whether people want hosted links. To read its weekly totals, log in to the maintainer's Cloudflare account with `npx wrangler@4.168.0 login`, then run

```sh
npx wrangler@4.168.0 d1 execute litescape-links --remote --config website/wrangler.jsonc --command "$(cat website/links.sql)"
```

Each row shows a Monday UTC week and entry with at least one counted load. Only a single `from=export` or `from=door` selects that entry. Everything else counts as `other`. A copied address drops the label. A reload counts as another visit. The first vote on a page counts toward its load's week, even across Sunday midnight. The Worker accepts votes for the current and preceding week.

Read the percentage as votes divided by loads for that row. The old `opened` and `wanted` totals cover different audiences and stay separate. These are approximate page counts, not unique people. Each running Worker limits an address to five loads and five vote requests per hour across all entries, in memory only. Shared addresses, failed requests and repeated visits can skew the result.

## Parallel PRs

Several PRs are often open at once, so new code goes where other PRs aren't also adding things.

- **Strings.** The locale files in `src/client/resources/web/locales/` and `desktop/locales/` are sorted by key, in code-point order of the English text, and Biome fails a file that isn't. Add a string anywhere in each file and run `node web-dev/locales.mjs`, which sorts them. When a rebase or merge stops on a locale file, run the same command: it keeps both sides' strings, sorts the files and stages them, so `git rebase --continue` is all that's left. If both sides changed the same string, it keeps the version on `HEAD` (main's during a rebase, yours during a merge), names the string and leaves that file unstaged for you to check.
- **Game test.** A new feature's blocks and checks go in a class of their own next to `EndToEndTest.java`, like `PlacedItems` or `Builders`. Its `build(TestServerContext)` places its blocks after the row of special blocks, and its `verify(Views)` gets the recorded views, the share and their ids once the share is set up. Call both from the marked spots in `EndToEndTest`, keeping the calls in name order, and leave the world and the share as you found them. Checks that count across features, like the block entities after Load, stay in `EndToEndTest`.
- **README.** Add a feature bullet next to the related feature. When a rebase stops on `README.md`, keep both sides' bullets.

## License

By contributing, you agree that your work is released under the [MIT License](LICENSE), and the images the [open look](open-look/README.md#license) draws under CC0.
