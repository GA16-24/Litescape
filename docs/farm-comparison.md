# Which Farm Test results can I trust?

A completed run tells you what reached storage in a copy of your build. Check whether its essential inputs survived the copy before using that number to plan a farm.

## Minecraft 26.3 baseline

The [first batch](https://github.com/GA16-24/Litescape/actions/runs/51558657335) used Litescape 0.6.1 built from this branch at `903ac629`, Fabric Loader 0.20.1, Fabric API 0.167.0+26.3, Java 25 and schematic data version 5023. Each pair ran on one hosted Ubuntu 24.04 runner. These are observations on this build, with no claim about releases that have yet to run the checks.

| Setup                                                     | Farm Test                                  | Normal speed                                                  | What to trust                                                                                                                                |
| --------------------------------------------------------- | ------------------------------------------ | ------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------- |
| Lever, piston and pumpkin, 200 ticks                      | 1 pumpkin                                  | 1 pumpkin                                                     | Startup only. Both windows scale to 360/h. There is no second pumpkin.                                                                       |
| Fed furnace, 1,100 then 2,100 ticks                       | 5 then 10 ingots                           | 5 then 10 ingots                                              | Steady production in this setup. Both averaged 327.3/h then 342.9/h from cold. The extra 1,000 ticks give 360/h.                             |
| Three beds and villagers, 1,200 ticks, three seeds        | No villagers or golems                     | Three villagers slept and a golem appeared every time         | Unsupported. Check the village in a real world. No ingot rate was tested.                                                                    |
| Dark room, AFK at (44, 99, 12), 600 ticks                 | No monsters or drops                       | No monsters or drops                                          | Moving close suppressed spawning.                                                                                                            |
| Drop tower, AFK at (4, 99, 12), 2,400 ticks               | 46, 27, 23 drops                           | 59, 50, 45 drops                                              | Spawning worked. Treat the rate as uncertain.                                                                                                |
| Eight enclosed spawning floors, same far AFK, 1,200 ticks | Peak 73, at or above 70 for 902 samples    | Peak 73, at or above 70 for 890 samples                       | Both reached the global cap. No local or multiplayer cap claim.                                                                              |
| One dropper pulse through a portal, 200 ticks             | No ticking at the intended Nether receiver | A cold receiver began ticking and the cobblestone aged to 180 | Unsupported paired build. An item appeared in the simulator's Nether too, but a job cannot supply the second structure or count its storage. |

The [cap check](https://github.com/GA16-24/Litescape/actions/runs/51560369446) used `51797e74`. The [raw baseline](../journeys/farm/baseline.jsonl) combines those observations with the first batch. For example, the three hostile pairs added 1.598, 2.431 and 2.500 MSPT in sprint mode and 1.543, 1.895 and 2.004 MSPT at normal speed. These are separate measurements. The [smoke repeat](https://github.com/GA16-24/Litescape/actions/runs/51559666916) recorded +0.024 and −0.031 MSPT for the same one-pumpkin result.

The iron control places a stationary zombie across a fence after 400 ticks of sleep opportunity. The golem must appear naturally. The [documented omission of schematic entities](../README.md#farm-test) removes an essential input. The portal control adds a second portal in the Nether before activation, with no forced Nether chunks. It observes the destination chunk and item age without loading chunks during measurement. These are checks of prerequisites, without a kill chamber, Nether storage or a claim about long-term portal tickets.

The hostile room has open trapdoors, a fall and a hopper floor. In the first three pairs (seeds 665, 666 and 667), Farm Test averaged 960 drops/h against 1,540/h. The difference was −580/h with sample SD 165.2/h and a 95% margin of 410.5/h. Neither side reached the global cap of 70 in those windows. Peak hostile counts were 38, 35, 30 and 40, 41, 44 respectively. The app's “mobs” field includes more than monsters. The probe reads the spawn manager's category counts and uses its spawnable chunk count for the global threshold.

The [repeat](https://github.com/GA16-24/Litescape/actions/runs/51560822806) at `d8ecdf0b` did **not** reproduce a consistent shortfall. In the two matched pairs the simulator collected 43 vs 36 and 59 vs 48. Seed 667 gave 44 vs 68, but the stand-in had aged 2,406 ticks against 2,400 on the reference. Farm Test adds its player before waiting for chunk readiness. Both output windows were 2,400 ticks but that extra exposure could affect spawning. The [repeat data](../journeys/farm/repeat.jsonl) keeps all three. The report marks the third pair unmatched, omits its rates, counts only two matched pairs and withholds the statistical screen until all three match. Hostile yield is inconclusive and there is no confirmed counting bug.

### What to do with these results

- Run repeatable machinery for long enough to see several cycles. Compare two durations before extrapolating an initial stock of items.
- For entity or portal builds, explain the missing villagers or second dimension before treating empty storage as a failed farm. Supporting them would require reconstructing the starting entities or placing and observing both dimensions.
- Before treating a drop gap as a counting bug, record hopper contents at job completion, then isolate chunk readiness, sprint pacing and stand-in behavior one change at a time. A terrain-filled server with other players needs its own measurement.

## Repeat the comparison

The [Farm comparison workflow](../.github/workflows/farm.yml) runs a redstone check after relevant main changes. It runs the full set weekly and offers either set under **Run workflow**. It has read-only repository access and no release or publishing steps.

On an authorized Minecraft production-test machine with Java 25 and Node 24, from the repository root run

```sh
node journeys/farm/run.mjs smoke
node journeys/farm/run.mjs full
```

The first command is the quick check. The second includes it. Look in `build/farm-results/results.json` for the revision, versions, world settings and raw measurements and `summary.md` for the comparison. Hosted artifacts last 90 days. To smoke test the report without Minecraft, run `node --test .github/farm.test.mjs`. The tests replay the raw baseline and inject missing outputs and invalid measurements. The first batch should trigger the hostile divergence alert. The normal smoke comparison must pass. The extended command exits nonzero for a mismatch, failed control, unequal player exposure, no delivery across an entire side or a statistical alert. An unsupported row with a working reference documents the limit separately. The workflow is independent of release checks.

## How the two servers differ

- [Fixtures](../journeys/farm/fixtures.mjs) define geometry and controls once. The simulator sends an in-memory schematic through the desktop [job builder](../desktop/farm.js) to a fresh production server with the farm flag enabled. The probe writes the job before startup and dispatches `litweb-farm run`. It reads the same published [Farm](../src/main/java/dev/ga16/litweb/Farm.java) status as the app. This skips file parsing, the window and its formatting.
- Another fresh server runs the same release jar with the farm flag off. It builds with vanilla commands, activates the lever or supplies input stacks and counts only designated output slots at the end. The [probe](../src/gametest/java/dev/ga16/litweb/test/FarmTrial.java) checks the reference clock is unfrozen at 20 TPS and measures actual server ticks. It never calls the simulator for the reference count. Initial output inventories are empty. Inputs last longer than either furnace window.
- Both use a fresh flat air Overworld, plains, easy difficulty, view and simulation distance 10, the same seed within each pair, the same build chunks forced and the same tick window. The clock starts in daytime except for the iron trial at night. Chunk loading and setup take variable time before activation. Only the hostile tests have a player. The reference has a ticking creative server player with an inert connection. Farm Test uses its own stand-in at the same block. Neither test uses a logged-in account, a real save or competing players. The Nether still generates normally.
- Both servers listen on loopback with a temporary game directory. The command uses the project's existing production server test. The trial hook only runs on the opted-in Minecraft 26.3 game-test build. The test classes are absent from the shipped jar.
- Multiply the item count by 72,000 and divide by elapsed game ticks. The app counts changes across non-fed containers and filters fed item types. A mismatch with physical deliveries deserves investigation, especially if items are still in transit. Compare both item IDs and counts for deterministic output.
- Raw incremental MSPT is mean active tick time minus mean idle tick time over a 200-tick idle sample. The simulator sprints both periods and measures idle before forcing the farm chunks. The reference includes chunk loading during normal idle. Startup, JIT, runner load, sprint pacing and observation overhead differ. Keep the two signed readings separate. A negative estimate is noise, and the app rounds and clamps its cost at zero. Neither reading predicts headroom on another computer.

## Interpreting failures

A missing result, wrong job, bad clock, missing control or deterministic mismatch needs investigation. Check the raw pair, then repeat with the same versions and seeds. An unsupported case records the missing capability even if its reference works. A failed reference leaves the comparison inconclusive.

World seeds do not replay entity randomness. The hostile comparison uses the three per-seed differences in aggregate drops per game hour. It flags a mean difference outside ±4.303 times the sample standard deviation divided by √3 (a two-sided paired t screen with two degrees of freedom). Treat that screen as exploratory given three short, discrete trials. A wide interval containing zero does not establish equivalent rates. Inspect per-item counts, the peak hostile population, global cap and ticks at or above that cap before attributing a difference to the simulator.
