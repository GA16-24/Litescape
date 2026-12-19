# CI health

Open [CI health in Actions](https://github.com/GA16-24/Litescape/actions/workflows/ci-health.yml) and choose a successful run. The summary compares UTC days by workflow, event and change scope. Start with the p90 for the same kind of change on two days, check the sample counts, then follow the longest waits to their jobs. The current day and the oldest day may be partial.

The report runs daily at 08:23 UTC. Maintainers can also use **Run workflow** on main. It never starts a build, retries a job or posts to a PR. Each run keeps `report.md` and `report.json` in its **ci-health** artifact for 90 days, subject to repository retention. Download the JSON for longer comparisons. Use the newest observation of each run ID when combining snapshots because the windows overlap and later snapshots can include reruns and merges.

## Reading the numbers

Each cell shows nearest-rank p50/p90 and the number of observations. A dash or JSON null means missing data. Timings are in seconds. Cancelled runs contribute to run counts, runner use and cache samples only.

- **Queue** measures run creation to the first assigned job starting on attempt one. For delays later in a matrix, check `jobQueue` in the JSON. It measures job creation to start across executed attempts.
- **Execution** spans the first start to the last job finishing in attempt one. It includes waits between jobs. **First failure** measures from run creation to the earliest failed step finishing across attempts, falling back to the failed job's completion.
- **Green** measures run creation to the latest successful workflow result, using its update timestamp. It includes delays before reruns. Each workflow has its own clock. A single successful workflow cannot establish that every required check passed.
- **PR merge** measures PR creation to merge for pull request runs matching the final head SHA of one merged PR among the 100 most recently updated closed PRs. An explicit PR association must also match the PR number. Earlier revisions and ambiguous matches have no merge sample. A PR can appear in several workflows.
- **Runner minutes** sum assigned job durations across attempts, including parallel jobs and cancelled work. **Total min** sums those observations for the group. JSON stores per-run values in seconds. Skipped jobs and copies of earlier jobs whose start predates their creation are excluded. This estimates Actions runner use without billing multipliers, rounding per job or private Mac work.
- **Cache** samples one successful Gradle setup per eligible run, using run ID modulo the number of candidates. The JSON includes the sampled job ID and candidate count. A restore of Gradle user home, including a fallback key, counts as a hit. Only explicit misses count as misses. Disabled caching, absent logs and unfamiliar messages are unknown. Divide hits by hits plus misses for the known restore rate. Three zeros mean no sample.
- **Scope** comes from the first CI selector's `docs`, `app` or `full` output, including the earlier docs/code split. Other workflows inherit the scope only with a single matching CI run on the same SHA and event family. Missing or ambiguous scope and conflicting PR associations stay unknown.

## Bounds and verification

The collector reads the newest 300 completed workflows created in the past seven days and reports CI, CodeQL, dependencies, PR size, desktop and multiplayer. It flags truncation and excludes incomplete lists, runs exceeding 100 jobs across attempts and runs that advanced during collection. On busy days this is a sample. A confirmed API rate limit stops new reads and flags partial coverage. An empty window produces an empty report. If eligible runs exist but none has a complete job list, collection fails. The job has four concurrent readers, a 15-minute limit and at most 904 GitHub API calls. It reads at most 4 MiB per sampled log in memory. Only the reviewed main checkout runs with read-only permissions. No log text, PR titles, branch names, cache keys or signed URLs go into reports.

To reproduce locally with Node 24 and a GitHub CLI login with Actions and pull request read access, run these commands from the repository root.

```sh
node --test .github/ci-health.test.mjs
report_dir=$(mktemp -d)
GH_TOKEN="$(gh auth token)" node .github/ci-health.mjs "$report_dir"
cat "$report_dir/report.md"
```

### Initial observations

On 19 December 2026 at 05:18 UTC the collector sampled 272 runs from the latest 300 completed workflows. The 49 CI pull request runs included 11 cancellations, two failures and 36 successes. The successful runs had a median of 570 seconds to green. Use this mixed sample to check the collector. Compare like scopes when setting performance targets.

| CI run                                                                                   | Queue | Execution | First failure | Green | PR merge | Runner seconds |
| ---------------------------------------------------------------------------------------- | ----: | --------: | ------------: | ----: | -------: | -------------: |
| [Successful head of #519](https://github.com/GA16-24/Litescape/actions/runs/50443931153) |     3 |       336 |             — |   340 |     1556 |           4783 |
| [Earlier failure](https://github.com/GA16-24/Litescape/actions/runs/50442196555)         |     4 |       377 |            63 |     — |        — |           4642 |
| [Partial rerun](https://github.com/GA16-24/Litescape/actions/runs/50007869488)           |     3 |       637 |           263 |  1257 |     1356 |           5128 |

For the first row, sum the 25 job durations and compare the earliest start and latest finish. The [sampled Gradle job](https://github.com/GA16-24/Litescape/actions/runs/50443931153/job/155646504150) restored a cache. The partial rerun returned 52 job records with 31 actual executions. GitHub may expire the source logs before the reports.
