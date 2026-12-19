# Measure large files in the viewer

## Read the automated trend

[Viewer performance](https://github.com/GA16-24/Litescape/actions/workflows/viewer-performance.yml) checks main daily at 04:41 UTC. It skips browser setup if the viewer, open textures, benchmark, dependencies and workflow are unchanged since the last successful scheduled run. A failed measurement leaves those changes eligible for retry. Only small tests run on PRs.

Open a measurement run's summary to see the three most recent first-parent commits that changed `src/client/resources/web/`. Each gets three cold/warm trials on the same Ubuntu runner using the city build. The benchmark reads each viewer directly from Git. All three share the run's benchmark, open textures, Node and Chromium. This isolates viewer changes, so the report cannot attribute changes in the textures or benchmark itself. The 30-minute job measures one profile at a time. **Run workflow** on main repeats the comparison even when nothing changed and also offers perimeter and megabase.

Hosted software rendering exceeded 150 seconds on the first 120-interval city orbit. The rolling report uses `--short-orbit` (report version 2) for all three viewers. It covers the same full turn in 20 larger steps, keeping the build, viewport and load checks unchanged. Each trial’s p95 is the second slowest interval and is particularly sensitive to stalls. The default manual run still takes 120 intervals (version 1). The two protocols cannot be compared.

Each warning compares the newest viewer with one of the older two. Check both comparisons for gradual changes. Red jobs indicate a collection or reporting failure. Slow measurements only produce advisories. The runner measures oldest to newest, so a change in host load during a job can bias the comparison. Repeat before attributing a slowdown to a commit.

For a closer look, download the `viewer-performance-<sha>-<run>-<attempt>` artifact within 90 days. It contains `summary.md` and `report.json` with all three raw reports, fixture hashes, environments, costs, comparison limits and warnings. Keep a copy for longer investigations. Use the within-run deltas when reading successive reports, as the host and renderer can change between jobs. The window can miss intermediate commits on busy days.

## Repeat locally

Run this on a quiet Mac or Linux machine with Node 24, Git and `ps`. Keep power mode, display and other workloads steady. On a shared runner take its exclusive checks lock for the whole measurement.

To reproduce an older report, first check out its benchmark commit (`sha` in `report.json`) in a clean clone with full history. Use its recorded profile in place of `city`. Running on today's main can select a different set of viewer revisions.

```sh
npm ci --prefix web-dev
web-dev/node_modules/.bin/playwright-core install chromium
# Reproduce the rolling report in build/viewer-performance/ from a clean checkout with full history.
node .github/viewer-performance.mjs city
# Or collect individual reports.
mkdir -p build/perf
node web-dev/benchmark.mjs > build/perf/base.json
# Repeat on the revision under test, keeping the same benchmark and dependencies.
node web-dev/benchmark.mjs --baseline build/perf/base.json > build/perf/current.json
node -p 'require("./build/perf/current.json").comparison'
```

Use a separate file per profile. Pass `--profile city` (default), `perimeter` or `megabase` on both runs. Each generates one 256 × 256 × 256 schematic with [big-builds.mjs](../web-dev/big-builds.mjs). The seed is 12345. The report records the file hash, occupancy, revision, dirty flag, hardware, software, viewport, raw trials and total seconds including setup. Use clean commits for published comparisons. Keep reports outside the source tree or under ignored `build/`.

For a specific historical viewer, pass `--viewer <full-commit-sha>` to `web-dev/benchmark.mjs`. Use only trusted revisions. The report's `revision` identifies the viewer and `harness` identifies the checkout running the test. A viewer that no longer matches the probe may fail to load. Inspect that error before interpreting any timings.

## What a trial measures

- **Cold and warm load** measure navigation through a frame after the last mesh, with the expected block count, all layers and visible triangles. Each pair starts in a fresh headless Chromium process. The second navigation reuses its profile. The runner checks the main module came from cache on the second open only. Both fetch the schematic uncached from loopback, parse it in the file worker and render with the open look. Browser startup, OS disk cache, Minecraft and the desktop launcher are outside this measurement.
- **Frame times** cover 120 intervals by default or 20 with `--short-orbit` during a fixed camera orbit after the warm load. Each sample requires a new render. Times measure main-thread frame pacing, including stalls. They do not measure physical display presentation. The report takes each orbit’s median and nearest-rank 95th percentile before combining trials.
- **RSS** sums the resident memory of processes Chromium reports after the orbit, in MiB. Shared pages may count more than once. It includes browser overhead and does not measure peak usage or dedicated GPU memory.

## Read the comparison

Run five pairs by default. Use `--runs N` for longer experiments (minimum three). Each metric shows the median, median absolute deviation (MAD), sample standard deviation (SD), minimum and maximum. A comparison rejects different fixtures, environments or report versions and recomputes the baseline from raw samples.

An advisory means the candidate median exceeds the baseline median by more than all three of the relative budget, absolute budget and three baseline MADs. Frame comparisons also require a rise greater than three baseline SDs because frame intervals can cluster at several refresh rates while the MAD is zero. Repeat on the same idle machine and inspect the raw trials before investigating. A noisy baseline can hide a real change. No advisory changes the exit code. Missing measurements, invalid baselines and browser errors fail the command.

To verify detection, use a separate output file. This delays each schematic response by 1.5 seconds and adds a 250 ms stall every tenth frame inside the benchmark. Check both load times and the 95th percentile frame time on a machine with adequate headroom. Injected reports cannot serve as baselines.

```sh
node web-dev/benchmark.mjs --runs 3 --inject --baseline build/perf/base.json > build/perf/slow.json
node -p 'require("./build/perf/slow.json").comparison.metrics'
```

## Initial advisory budgets

| Metric                         | Relative increase | Absolute increase |
| ------------------------------ | ----------------: | ----------------: |
| Cold or warm load              |               15% |            100 ms |
| Median frame interval          |               15% |              3 ms |
| 95th percentile frame interval |               20% |              5 ms |
| Browser RSS                    |               10% |            64 MiB |

These are starting points for investigation. A tenth of a second on load and a fraction of a 16.7 ms frame are useful on fast machines. Relative limits matter more for slower runs. Recalibrate with fresh pairs when changing the benchmark, browser or hardware. Bump the report version when changing the measurement protocol.

On an Apple M4 with 16 GiB, macOS kernel 25.6.0, Node 24.24.0 and Chromium 151.0.7922.34 using Metal, two five-trial city runs took 67 seconds each. Cold medians were 888 and 808 ms, warm medians 773 and 764 ms and RSS medians 1,184 and 1,190 MiB. Both median frame intervals were 100 ms, but the 95th percentiles moved from 100.5 to 141.2 ms without a code change. The first run’s median frame MAD was zero even though individual trial medians ranged from 16.7 to 133.3 ms. Including SD raised the 95th percentile warning level from 123.3 to 150.9 ms. These timings describe this headless setup only.

That first baseline put the median frame warning at 230.3 ms. A steady 150 ms per frame would clear both frame limits despite a 50% rise in the median. Look at the reported percentage changes even when no advisory fires.

With the automated three-trial count on b555384c and the same Mac setup, three clean city runs took 36–38 seconds each. Cold medians ranged from 587 to 678 ms, warm from 626 to 647 ms, frame p50 from 83 to 100 ms, p95 from 121 to 140 ms and RSS from 1,183 to 1,203 MiB. Neither repeat raised an advisory against the first. The injected run raised only cold (2,259 ms), warm (2,146 ms) and p95 (251 ms) advisories. Hosted software rendering can have different variability.
