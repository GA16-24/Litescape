# Which Farm Test results can I trust?

A completed run tells you what reached storage in a copy of your build. Check whether its essential inputs survived the copy before using that number to plan a farm.

## Minecraft 26.3 baseline

The [first batch](https://github.com/GA16-24/Litescape/actions/runs/51558657335) used Litescape 0.6.1 built from this branch at `903ac629`, Fabric Loader 0.20.1, Fabric API 0.167.0+26.3, Java 25 and schematic data version 5023. Each pair ran on one hosted Ubuntu 24.04 runner. These are observations on this build, with no claim about releases that have yet to run the checks.

| Setup                                                     | Farm Test                                  | Normal speed                                                                | What to trust                                                                                                                                |
| --------------------------------------------------------- | ------------------------------------------ | --------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------- |
| Lever, piston and pumpkin, 200 ticks                      | 1 pumpkin                                  | 1 pumpkin                                                                   | Startup only. Both windows scale to 360/h. There is no second pumpkin.                                                                       |
| Fed furnace, 1,100 then 2,100 ticks                       | 5 then 10 ingots                           | 5 then 10 ingots                                                            | Steady production in this setup. Both averaged 327.3/h then 342.9/h from cold. The extra 1,000 ticks give 360/h.                             |
| Three beds and villagers, 1,200 ticks, three seeds        | No villagers or golems                     | Three villagers slept and a golem appeared every time                       | Unsupported. Check the village in a real world. No ingot rate was tested.                                                                    |
| Dark room, AFK at (44, 99, 12), 600 ticks                 | No monsters or drops                       | No monsters or drops                                                        | Moving close suppressed spawning.                                                                                                            |
| Drop tower, AFK at (4, 99, 12), 2,400 ticks               | 39, 23, 24 drops                           | 34, 41, 23 drops                                                            | Inconclusive yield. Three of four trials had matched setup times.                                                                            |
| Eight enclosed spawning floors, same far AFK, 1,200 ticks | Peak 73, at or above 70 for 986 samples    | Peak 73, at or above 70 for 941 samples                                     | Both reached the global cap. No local or multiplayer cap claim.                                                                              |
| One dropper pulse through a portal, 200 ticks             | No ticking at the intended Nether receiver | A cold receiver began ticking and cobblestone was beside its frame at age 8 | Unsupported paired build. An item appeared in the simulator's Nether too, but a job cannot supply the second structure or count its storage. |

The [raw baseline](../journeys/farm/baseline.jsonl) uses the first batch for the piston, furnace and village. The AFK and portal rows use the [corrected trial](https://github.com/GA16-24/Litescape/actions/runs/51562435095) at `aa562861` and the [fourth seed](https://github.com/GA16-24/Litescape/actions/runs/51563630457) at `89961f64`. The [smoke repeat](https://github.com/GA16-24/Litescape/actions/runs/51559666916) recorded +0.024 and −0.031 MSPT for the same one-pumpkin result.

The iron control places a stationary zombie across a fence after 400 ticks of sleep opportunity. The golem must appear naturally. The [documented omission of schematic entities](../README.md#farm-test) removes an essential input. The portal control adds a second portal in the Nether before activation, with no forced Nether chunks. It requires a ticking destination chunk and a cobblestone item older than one tick at or beside the frame. The observer requests no chunks during measurement. These are checks of prerequisites, without a kill chamber, Nether storage or a claim about long-term portal tickets.

In the corrected run, seed 667 saw nine setup ticks in the simulator and one on the reference. The [baseline](../journeys/farm/baseline.jsonl) preserves all 52 and 28 drops in that unmatched trial and excludes both from rate estimates. After that mismatch we added seed 668. Seeds 665, 666 and 668 each had one setup tick per side. Farm Test averaged 860 drops/h against 980/h on the reference. The paired difference was −120/h with a sample standard deviation of 368.6/h and an exploratory 95% margin of ±915.8/h. This spread leaves even the direction of the difference uncertain.

The hostile room has open trapdoors, a fall and a hopper floor. The app's “mobs” field includes more than monsters. The probe reads the spawn manager's category counts and uses its spawnable chunk count for the global threshold.

The simulation places its stand-in before waiting for chunk readiness. The reference allows one tick between placement and the output window, the earliest Farm Test can start. The probe counts player presence at each tick start including the final active tick. Subtract the requested duration for setup exposure. A missing measurement or anything other than one setup tick on **both** sides gives an unmatched row with no rates. The raw file retains both counts. The statistical screen requires at least three matched trials. Each full run requests four seeds regardless of the results.

An [earlier repeat](https://github.com/GA16-24/Litescape/actions/runs/51560822806) showed player ages of 2,406 and 2,400 on seed 667. That observer sampled at tick end after the simulator removed its stand-in. Even equal reported ages could hide extra exposure. The [old readings](../journeys/farm/repeat.jsonl) are a regression case for rejecting unverified comparisons. No rates or tolerances use those measurements.

### Why an AFK comparison can fail

The [0.6.2 serial check](https://github.com/GA16-24/Litescape/actions/runs/51569209650) recorded six setup ticks against one on hostile seed 667. Both collection windows lasted 2,400 ticks. Its 58 and 31 drops stay excluded. The original reference forced the eight build chunks before idle. [Farm Test](../src/main/java/dev/ga16/litweb/Farm.java) requests them after idle, adds the stand-in after pasting and waits for every chunk to tick entities before taking the initial inventory. When loading takes longer, the player can affect spawning before collection starts.

A [fixed-seed probe](https://github.com/GA16-24/Litescape/actions/runs/51574558917) repeated the original simulator setup six times. The player arrived before all eight chunks were ticking every time. They first ticked together on player ticks 11, 2, 7, 9, 12 and 8. Each number exactly matched that trial's setup duration. Two additional pairs started with ticking chunks. Both recorded 2,401 player ticks per side. The [raw records](../journeys/farm/readiness.jsonl) contain the earlier serial pair followed by all eight probe trials on seed 667.

For the comparison, both AFK servers now request the same chunks and wait for ticking entities **before** starting their idle samples. No player is present during this wait. The probe records that wait as `warmupTicks` and checks `readyAtJoin` at the first tick with a player. If readiness fails or either player has an extra tick, inspect both observations in `results.json`. Never subtract warmup from player presence or pool the unmatched output.

This measures a farm in already ticking chunks. It does not predict how often a fresh desktop test will see extra player time. Moving the actual stand-in until after the loading check would change which ticks allow spawns and needs a separate product decision.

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

The first command is the quick check. The second includes it. Look in `build/farm-results/results.json` for the revision, versions, world settings and raw measurements and `summary.md` for the comparison. Hosted artifacts last 90 days. To smoke test the report without Minecraft, run `node --test .github/farm.test.mjs`. The tests replay the raw baseline and inject missing outputs and invalid measurements. The normal smoke comparison must pass. The extended command exits nonzero for a mismatch, failed control, unequal player exposure, no delivery across an entire side or a statistical alert. An unsupported row with a working reference documents the limit separately. The workflow is independent of release checks.

## How the two servers differ

- [Fixtures](../journeys/farm/fixtures.mjs) define geometry and controls once. The simulator sends an in-memory schematic through the desktop [job builder](../desktop/farm.js) to a fresh production server with the farm flag enabled. The probe writes the job before startup and dispatches `litweb-farm run`. It reads the same published [Farm](../src/main/java/dev/ga16/litweb/Farm.java) status as the app. This skips file parsing, the window and its formatting.
- Another fresh server runs the same release jar with the farm flag off. It builds with vanilla commands, activates the lever or supplies input stacks and counts only designated output slots at the end. The [probe](../src/gametest/java/dev/ga16/litweb/test/FarmTrial.java) checks the reference clock is unfrozen at 20 TPS and measures actual server ticks. It never calls the simulator for the reference count. Initial output inventories are empty. Inputs last longer than either furnace window.
- Both use a fresh flat air Overworld, plains, easy difficulty, view and simulation distance 10, the same seed within each pair, the same build chunks forced and the same tick window. The clock starts in daytime except for the iron trial at night. Chunk loading and setup take variable time before activation. Only the hostile tests have a player. The reference has a ticking creative server player with an inert connection. Farm Test uses its own stand-in at the same block. Neither test uses a logged-in account, a real save or competing players. The Nether still generates normally.
- Both servers listen on loopback with a temporary game directory. The command uses the project's existing production server test. The trial hook only runs on the opted-in Minecraft 26.3 game-test build. The test classes are absent from the shipped jar.
- Multiply the item count by 72,000 and divide by elapsed game ticks. The app counts changes across non-fed containers and filters fed item types. A mismatch with physical deliveries deserves investigation, especially if items are still in transit. Compare both item IDs and counts for deterministic output.
- Raw incremental MSPT is mean active tick time minus mean idle tick time over a 200-tick idle sample. The simulator sprints both periods. Current AFK comparisons start both idle samples with the build chunks ticking. For other fixtures and the original baseline, the simulator measures idle before forcing those chunks while the normal server includes chunk loading in idle. Startup, JIT, runner load, sprint pacing and observation overhead differ. Keep the two signed readings separate. A negative estimate is noise, and the app rounds and clamps its cost at zero. Neither reading predicts headroom on another computer.

## Interpreting failures

A missing result, wrong job, bad clock, missing control or deterministic mismatch needs investigation. Check the raw pair, then repeat with the same versions and seeds. An unsupported case records the missing capability even if its reference works. A failed reference leaves the comparison inconclusive.

World seeds do not replay entity randomness. The hostile comparison uses only matched per-seed differences in aggregate drops per game hour. It flags a mean difference outside a two-sided 95% paired t interval around zero. Multiply the sample standard deviation by 4.303/√3 for three pairs or 3.182/√4 for four. Treat that screen as exploratory given so few short, discrete trials. A wide interval containing zero does not establish equivalent rates. Inspect per-item counts, the peak hostile population, global cap and ticks at or above that cap before attributing a difference to the simulator.
