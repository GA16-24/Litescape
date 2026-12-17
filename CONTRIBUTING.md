# Contributing

Litescape is a small project with one maintainer. Reviewing a PR takes more time than writing one, so this guide exists to make your PR quick to review and likely to merge.

The short version: fix one real bug, show that the fix works, and use the PR template.

## Before you open a PR

- **Search first.** Check open issues and PRs. If one already covers your problem, test it and comment with what you saw. That helps more than a second PR.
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

Fix one problem. Include every change the fix needs: the mod, the web app, the game test and the README if behavior changes. Cleanup and a second fix go in their own PRs.

### Show that it works

Say how you found the bug, how you checked the fix, and what you saw. "Tests pass" is not evidence.

- Web viewer changes need before and after screenshots. Add a short video when the change is about motion, timing or the camera.
- Multiplayer changes need a test on a dedicated server with at least two clients, or a note saying you couldn't run one.
- Shader changes name the packs you tried.

Upload screenshots and videos to the PR. Do not commit them.

### Keep it passing and mergeable

CI must be green. Run the same checks locally before you push (see [Local checks](#local-checks)). Rebase on `main` when your PR conflicts. A PR that stays red or conflicting for 14 days with no reply gets closed.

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
# One Minecraft version per run; CI runs every test.<version> line in versions/*/gradle.properties.
./gradlew productionTest -Ptest_minecraft=26.3 --init-script .github/ci.init.gradle --warning-mode=fail

# Web app: lint, format, import order (warnings fail), then unit tests
npx @biomejs/biome@2.6.6 ci --error-on-warnings .
node --test 'web-dev/*.test.mjs' 'desktop/*.test.mjs' 'open-look/*.test.mjs' '.github/*.test.mjs'

# Comments in .js, .mjs, .java and .css: four lines at most, no section dividers, no commented-out code
node .github/comments.mjs
```

`npx @biomejs/biome@2.6.6 check --write .` fixes most Biome findings for you.

A docs-only PR, one that changes nothing but markdown at the root or in `.github/`, files in `.github/ISSUE_TEMPLATE/`, `.agents/` or `docs/`, and `LICENSE`, skips the Minecraft builds and game tests, the Stonecutter switch, dependency review, the browser export test and the CodeQL Java analysis. `.github/docs-only.sh` holds the list. The secret scan, workflow lint, Biome, Node tests and comment check still run.

Hosted PRs changing only `desktop/`, `website/` or `web-dev/` and optional documentation skip the Minecraft matrix and Stonecutter. Browser tests, security checks and applicable desktop builds still run. The viewer under `src/client/resources/web/` ships inside the mod, so it keeps the full matrix. A move checks both paths. Missing or empty diffs, unrecognized paths, main and merge groups get full coverage.

For the web dev server, shader dev server and fixtures, see the Development section of the [README](README.md#development). You can work on the web viewer without starting Minecraft.

### Where PR checks run

Every PR starts on GitHub-hosted CI. PR size checks the PR author's GitHub account ID on open, push and reopen.
All PRs by GA16-24 get `vouch:trusted`, including forks and workflow changes. Other authors get `vouch:untrusted`.
These labels identify the author only. They say nothing about who pushed the latest commit or whether it passed review.

After reviewing the exact head, the owner can move the Minecraft matrix, Stonecutter, web tests, secret scan and workflow checks to a private Mac.
Wait for PR size to finish. On the Mac, run `./vouch PR_NUMBER FULL_REVIEWED_SHA` from the private CI checkout.
The command leaves CI hosted if the merge or workflow definitions changed. Otherwise it marks the request with `vouch:local`,
cancels the portable hosted workflow and checks that merge on the Mac. Keep the terminal open until it finishes.
Only after the private checks pass does the command publish a result for the exact PR, head, merge, request and CI rerun.
The rerun verifies the owner, active request and result before reporting the four required checks. No label can start a Mac run.

A push or reopen requires a new local request. To withdraw one, run `./revoke PR_NUMBER` and rerun all jobs in CI for hosted verification.
Revocation keeps the author label. Reapplying a label cannot restore an old result.

The three CodeQL analyses and Dependency review remain required on GitHub. They use the public repository's code scanning and dependency graph integrations. PRs touching desktop packaging also keep their platform builds. Main and merge queues always run hosted CI.

## Project conventions

- The mod is one jar for client and server, built once per Litematica release line from the folders in `versions/`. `src/` is written for the newest Minecraft version. Code that differs on older versions goes in [Stonecutter](https://stonecutter.kikugie.dev/) comments (`//? if <1.21.5 {`), and `./gradlew build` compiles every version. A new Minecraft version gets a `versions/<line>/gradle.properties` with a `test.<version>` line for each version it covers, an entry in `settings.gradle`, and a rerun of `node .github/minecraft-advisories.mjs`, which lists the advisories in that Minecraft's own libraries for Dependency review. Its new blocks need textures in the [open look](open-look/README.md#adding-a-minecraft-version).
- Default to no comment. Write one only for something the code can't show and a reader would break without: a security check, a race, a Minecraft, OS or browser quirk, or an invariant another file relies on. Keep it to one line where you can and four at most, counting the `/**` and `*/` lines. Don't describe the fix you just made or record history; git has that.
- Code in `src/main` runs on both sides, so it can't touch client classes. Client-only code goes in `src/client`.
- The web app is plain ES modules with no build step. Don't add a bundler, framework or npm dependency. `vendor/` holds third-party code and is excluded from Biome. Don't edit it.
- New Gradle dependencies need a reason in the PR. Dependency review fails on any known vulnerability.
- Server reads must only touch chunks that are already loaded. Never load or generate terrain on behalf of a request.
- `README.md` is also the [Modrinth page](https://modrinth.com/mod/litescape). Every merge that changes it or `src/main/resources/assets/litweb/icon.png` pushes both there (`.github/workflows/modrinth.yml`), so write the README for players and link to repo files with relative paths.

## Reading the hosted-links count

The site's [/links](https://litescapemc.pages.dev/links) page asks whether people want hosted links. To read its totals, log in to the maintainer's Cloudflare account with `npx wrangler@4.168.0 login`, then:

```sh
npx wrangler@4.168.0 d1 execute litescape-links --remote --config website/wrangler.jsonc --command "SELECT * FROM counts"
```

`opened` is how many browsers came from the app's export dialog, `wanted` how many pressed "I'd use this". Both are approximate. A browser counts once until its site data is cleared, and each running copy of the Worker stops counting an address after five of each in an hour. It remembers that only in memory, so a determined person can still push the numbers up.

## Parallel PRs

Several PRs are often open at once, so new code goes where other PRs aren't also adding things.

- **Strings.** The locale files in `src/client/resources/web/locales/` and `desktop/locales/` are sorted by key, in code-point order of the English text, and Biome fails a file that isn't. Add a string anywhere in each file and run `node web-dev/locales.mjs`, which sorts them. When a rebase or merge stops on a locale file, run the same command: it keeps both sides' strings, sorts the files and stages them, so `git rebase --continue` is all that's left. If both sides changed the same string, it keeps the version on `HEAD` (main's during a rebase, yours during a merge), names the string and leaves that file unstaged for you to check.
- **Game test.** A new feature's blocks and checks go in a class of their own next to `EndToEndTest.java`, like `PlacedItems` or `Builders`. Its `build(TestServerContext)` places its blocks after the row of special blocks, and its `verify(Views)` gets the recorded views, the share and their ids once the share is set up. Call both from the marked spots in `EndToEndTest`, keeping the calls in name order, and leave the world and the share as you found them. Checks that count across features, like the block entities after Load, stay in `EndToEndTest`.
- **README.** Add a feature bullet next to the related feature. When a rebase stops on `README.md`, keep both sides' bullets.

## License

By contributing, you agree that your work is released under the [MIT License](LICENSE), and the images the [open look](open-look/README.md#license) draws under CC0.
