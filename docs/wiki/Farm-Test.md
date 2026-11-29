# Farm Test

The Litescape desktop app can test `.litematic` farm schematics in the background without opening Minecraft. It pastes your schematic into an empty void world on a local Fabric test server, stands a fake player at your chosen AFK spot, pulls your levers and buttons, tops up any containers you pick, fast-forwards the game the way `/tick sprint` does, and reports items per hour, smelting efficiency, and tick cost.

## Before your first farm test

The desktop app draws schematics using a copy of every block's look that the Litescape mod saves on your computer. Before using Farm Test for the first time, start Minecraft 26.3 with Litescape installed and wait a moment on the title screen so the mod can save it. You can close Minecraft afterward. The mod saves it again after you change resource packs or update the mod.

The test server runs Minecraft 26.3 and needs Java 25. The app looks for Java 25 in `JAVA_HOME`, your `PATH`, and the runtime folders of the Minecraft Launcher, Prism Launcher, Modrinth App, and CurseForge. Starting Minecraft 26.3 once through any of those launchers installs Java 25 automatically.

## Opening a schematic

1. Open the Litescape desktop app.
2. Click **Test a farm** on the waiting screen, or choose **Farm Test…** from the app menu (`⌘⇧F` on macOS, `Ctrl+Shift+F` on Windows and Linux).
3. Pick any `.litematic` file from the left sidebar. The list scans the `schematics/` folder inside every detected Minecraft instance (up to 4 folders deep, showing up to 500 files newest first).
4. To test a file stored elsewhere, click **Open file…** in the sidebar. The app remembers up to 50 manually opened files.

Schematics up to 16,777,216 blocks and 32,768 unique block states are supported. The farm is pasted at X 0, Z 0 with its bottom at Y 64 (or lower if needed to stay under the Y 320 build limit).

## Setting up a test

Open the **Farm test** panel on the right and configure what the farm needs.

### AFK spot

Click **Choose in 3D**, then click the solid block you would stand on. Click **Cancel** to stop picking.

- A creative-mode stand-in player waits there during the run so mobs spawn and despawn around it like a real player. Mobs leave it alone and explosions cannot hurt it.
- The spot must be a block with collision and two open blocks directly above it for your feet and head. If a block is in the way, Litescape highlights the blocking block in red and names it.
- Without an AFK spot no mobs spawn, so leave it empty only for farms that do not need a player nearby, such as furnace arrays.

### Levers and buttons to use

If the schematic contains any levers or buttons, click **Choose in 3D** and click each one the test should activate. Click **Done** (or press `Esc`) when finished.

- Each chosen lever is pulled once and each chosen button is pressed once after the farm is built, just before the game starts fast-forwarding.
- Picked blocks get numbered labels in the 3D view matching their rows in the panel. Pointing at a row highlights its block in 3D.

### Containers to keep full

For farms that need steady input items (such as a super smelter or brewer), click **Choose in 3D** under **Containers to keep full** and click the chests, trapped chests, barrels, hoppers, droppers, dispensers, or shulker boxes to refill continuously during the test.

Furnaces, smokers, and blast furnaces cannot be picked directly because their slots each serve a different role; pick the chests or hoppers that feed them instead.

For each container row, choose which item to keep it topped up with:

- Smelting inputs: Raw Iron, Raw Gold, Raw Copper, Cobblestone, Sand, Kelp, Cactus, Oak Log, Potato, Beef
- Fuel: Coal, Charcoal, Coal Block, Blaze Rod, Dried Kelp Block, Bamboo

The first container you pick defaults to Raw Iron and the ones after it default to Coal. Fed items are excluded from the farm's output totals so you only see what the farm actually produced.

### Duration, dimension, and biome

Pick how long to simulate, which dimension to paste in, and which biome to apply across the farm (plus an 8-block margin around it):

| Setting          | Options                                                                                                                                                     |
| ---------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Run for          | 10 minutes (12,000 ticks), 1 hour (72,000 ticks), 24 hours (1,728,000 ticks)                                                                                |
| Dimension        | Overworld, The Nether, The End                                                                                                                              |
| Overworld biomes | Plains, Desert, Swamp, Mangrove Swamp, Forest, Dark Forest, Taiga, Snowy Plains, Ocean, River, Beach, Jungle, Badlands, Savanna, Mushroom Fields, Deep Dark |
| Nether biomes    | Nether Wastes, Soul Sand Valley, Crimson Forest, Warped Forest, Basalt Deltas                                                                               |
| End biomes       | The End, End Highlands, End Midlands, Small End Islands, End Barrens                                                                                        |

## Running the test and reading results

On your first run, check **I agree to the Minecraft EULA**, then click **Run test**.

The first time you run a test, the app downloads the Fabric server, Minecraft 26.3, and Fabric API. After that, each test clears the previous build, times the empty server as a baseline, pastes the schematic, sets the biome, places the stand-in player, fills fed containers, uses the chosen levers and buttons, and fast-forwards.

You can stop a test early with **Stop test** and keep the counts gathered so far.

Once ticks start running, the panel shows live numbers:

- Farm time elapsed and simulation speed multiplier (for example, `1 hour of 1 hour farm time, 320× game speed`), plus the current mob count around the farm when an AFK spot is set or mobs are present.
- Collected items: every item gained in the containers inside the schematic that you did not pick to keep full, with both the total and the rate per hour. Click one or more item rows to select your target drops and see their combined rate per hour at the top.
- Smelting: when the build contains furnaces, smokers, or blast furnaces, Litescape shows items smelted per hour and what percentage of the furnaces' theoretical maximum speed that represents.
- Server cost: the difference in milliseconds per tick (MSPT) between the server running your farm and the empty baseline, shown as a share of Minecraft's 50 ms tick budget. If your server's ticks already take 45 ms, a farm adding 6 ms will cause lag.

## Current limitations

- Containers you do not pick under **Containers to keep full** start empty (item contents inside `.litematic` files are not copied into the test world).
- Block entity data such as mob spawner types or sign text is not copied.
- Entities saved in the schematic (mobs, villagers, minecarts, armor stands, item frames) are left out.
- The test world is an empty void with no surrounding terrain or caves, so mob farm rates represent a best case.
- Server cost is measured on your own computer's CPU, not on your multiplayer server's hardware.
- Blocks from mods not installed on the test server become air (and blocks missing from your exported block table appear under **Unknown blocks** in the Overview panel).
