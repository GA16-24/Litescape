<h1 align="center">Litescape</h1>

<p align="center">English | <a href="README.zh-CN.md">简体中文</a></p>

<p align="center">Litematica, but in a browser tab, and your friends can watch you build.</p>

<p align="center"><a href="https://litescapemc.pages.dev">litescapemc.pages.dev</a> has a live demo of the viewer.</p>

<p align="center">
  <img alt="Minecraft 1.21.1 to 26.3" src="https://img.shields.io/badge/Minecraft-1.21.1%E2%80%9326.3-555?style=flat-square">
  <img alt="Fabric Loader 0.20.1+" src="https://img.shields.io/badge/Fabric_Loader-0.20.1%2B-555?style=flat-square">
  <img alt="Litematica 0.29.1" src="https://img.shields.io/badge/Litematica-0.29.1-555?style=flat-square">
  <a href="LICENSE"><img alt="MIT License" src="https://img.shields.io/badge/license-MIT-555?style=flat-square"></a>
</p>

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/images/viewer-dark.png">
  <img alt="A cottage placement about 80% built. Placed blocks render normally, the unbuilt roof shows as see-through ghost blocks, and the side panel shows build progress and the problems left." src="docs/images/viewer-light.png">
</picture>

Litescape is a Fabric mod for Minecraft 1.21.1 to 26.3. It shows your Litematica selection and placements (and [BuildPrint](https://modrinth.com/mod/buildprint) builds) as 3D models in a browser tab. Share a placement on a server that runs the mod and everyone can watch the roof not get built.

## What you get

- **A real 3D view.** Select an area in Litematica and it shows up at `http://127.0.0.1:8723/` with your resource pack's textures.
- **Block IDs.** Overview lists non-vanilla namespaces and flags blocks Litescape doesn't recognize, even Minecraft blocks. Choose **Copy all** to share every affected ID and count after swaps, without the surrounding terrain. A namespace like `create` is a clue, not a list of required mods or versions. Inspired by [schrombomb's WorldEdit suggestion](https://github.com/EngineHub/WorldEdit/issues/2824).
- **Build progress.** Correct blocks look normal, missing ones are ghosts, wrong blocks are red, wrong orientation is amber, and redstone set up wrong (a backwards observer, a repeater on the wrong delay) is purple so it doesn't hide among cosmetic mistakes. States the game sets don't count as wrong: crops at another age, a lamp that is off, leaves that grew instead of being placed. Hover a block to see what is really there. A container holding the wrong items is pink, and its card lists what is missing or extra: hoppers, droppers, dispensers, crafters, furnaces and brewing stands must match slot by slot, chests, barrels and shulker boxes only in total. Containers the schematic leaves empty aren't checked. The game doesn't send a client what is inside containers, so on a server only shared builds get this check, and only players the server lets read regions see the items; others see that a container is wrong. "88 left" updates every 2 seconds. Press <kbd>N</kbd> to fly to the next wrong block and see what should be there.
- **Entities in the materials list.** Item frames and the items in them, armor stands and their gear, paintings, minecarts, boats and end crystals count as materials, in rows marked "Entity item". Build progress doesn't check entities against the world yet, so those rows show what you need, not what's placed. The 3D view draws item frames with their item, and armor stands with their gear, paintings, minecarts, boats and end crystals, as the game draws them. The desktop app draws item frames the same way, and the other entities once Minecraft has opened a world with Litescape installed, though its armor stands are bare; until then those are small markers. Hover one to see what it is. Mobs and dropped items are left out. What the schematic's chests, barrels and hoppers hold is listed too, in rows marked "In containers", so you can fill them once they're built. Tick "Hide items" to leave both kinds of rows out of the list, its Copy text and raw materials while you gather blocks; the choice is remembered.
- **Substitutes.** Built a hidden wall from cobblestone instead of stone on purpose? Walk to one of those blocks with <kbd>N</kbd> and choose "Accept cobblestone for stone in this build". Accepted blocks count as built, the legend shows how many there are, and the hover card still names what is really there. On a shared schematic only its owner or an operator can accept substitutes, and everyone who sees it gets the same list. Redstone parts such as repeaters, observers, pistons and hoppers can't be substituted, so a wrong delay stays purple.
- **Swap a material.** Hover a block in the materials list and click its replace button to pick another block: cobblestone stairs become stone brick stairs, oak planks become spruce. Every state follows. Stairs keep their facing, half and shape, slabs their type, logs their axis, and waterlogged blocks stay waterlogged; a property the new block doesn't have is dropped. The 3D view, the materials list, raw materials and Order mode change at once, and build progress compares the world with the new blocks (a server running an older Litescape keeps comparing with the old ones). Swaps stay in that window: nothing changes in Litematica, on the server or in the file, and a "Modified" tag in the top bar says so. Undo one or reset them all in the "Replaced in this view" panel. To keep the result, "Save as a new schematic" in that panel writes a copy of a Litematica placement's schematic with the swaps to Litematica's schematics folder as "<name> (replaced)". Chests, signs and other block entities follow their blocks, and the placement and its file stay as they were. The owner or a server operator can open the shared copy and choose "Update copy with these blocks" to apply the swaps for everyone. This keeps the same access, notes, surroundings and build credits. The owner can also send swaps from the original placement or use plain "Update copy" to restore its blocks. Export as web page also keeps the swaps: the page shows the replaced blocks and lists the swaps, saying the schematic itself still has the original blocks. Signs keep their text when they change wood, and chests, trapped chests and barrels keep their items between each other; a swap that would lose a block's items, text or patterns is refused. A substitute says what's built counts; a swap changes the plan.
- **Replace just the roof in Studio.** Open a local `.litematic` in the desktop app and choose **Studio**. Select one block, or choose **Opposite corner** and pick the other end of a box. Both corners count. With the canvas focused, use the arrow keys and Page Up or Page Down to aim, Enter to select and Shift+Enter to extend. Choose **Replace material**, pick a block and check the preview before you **Apply**. Layers change what you see. Only **Whole build** includes every match across the file. Undo or redo the swap in one step, compare with the original, then choose **Review copy** to save and reopen a separate checked file. Selection edits support up to 1,048,576 changed blocks. Studio refuses ambiguous overlapping blocks and edits that would disturb a block entity or scheduled tick.
- **Suggest materials.** Open someone else's shared copy, replace blocks in your viewer and choose “Send suggestion” under “Replaced in this view”. You can have one suggestion pending per build. The owner or a server operator can preview it on the latest copy, then accept it for everyone or decline it. Canceling the preview brings back their own local swaps.
- **Collect as a team.** Open the shared copy and choose **Claim** under a material in **Materials → Blocks**. Teammates see your name. Your inventory and checkmarks stay private. Choose **Release** to hand it off. Claims survive reconnects and clear when the server restarts or the shared plan changes. Both the server and your mod need this feature.
- **Jump to materials.** In Details, choose **Materials** beside the progress percentage or next to Overview when there’s no progress to show. The up arrow beside the Materials heading takes you back.
- **Material quantities.** Four candles on one block need four candles, a double slab needs two slabs and both halves of a door need one door. The list uses the item's stack size, so 17 signs are one stack plus one. Build progress still checks each block separately.
- **Build order.** The Order layer mode walks a schematic in survival order, one stage at a time, with the materials for each stage. Water waits for what holds it, and lava goes last so nobody makes obsidian by accident. It doesn't plan scaffolding or walking routes.
- **What you still need.** While you play, the materials list counts what you carry, including items inside bundles and shulker boxes, and shows how many of each block you have and how many you still need. A closed trapdoor that should be open or a repeater on the wrong delay stays on the problem list without asking you for another one. Tick a material once it waits in a chest. Blocks, entity items and container contents have separate ticks even when they use the same item. The app and browser remember ticks per schematic. Held and ticked materials sink to the bottom, and "Hide what I have" hides them. Your inventory stays on your computer and is never sent to the server or to the players you share with.
- **Measure.** Press <kbd>M</kbd> and click two blocks in perspective or Blueprint. The box size counts both ends. See how far to move along each axis and copy either block’s world coordinates. Shift-click picks the space just in front of a face. Click again to start over or press <kbd>Esc</kbd> to stop.
- **Blueprint view.** Press <kbd>B</kbd> or pick Blueprint under the layer modes for a view without perspective, from the top, front (south), back, left or right. With Layer slicing, Top is a block-by-block floor plan of one layer. Drag to turn it and it stays flat. Shader packs need perspective, so Blueprint shows the build without them. The view cube in the corner turns with the camera and shows where north is. Click one of its faces, edges or corners to look from that side, in Blueprint or in perspective.
- **Saved views.** Click the bookmark next to Fit, name a view like “Sorter wiring” and save it. Click its name to return to that angle, pivot, zoom, layer or build stage and block filters. Views stay in this browser for that version of the build. For a live build shared with everyone, copy a view link to show a friend on the same server. They need Litescape on the same local port and access to that build. The link leaves out your view name and server address.
- **Raw materials.** The materials list can count what you gather instead of the blocks you place: 64 stone bricks become 64 stone, 6 oak stairs become 3 oak logs, and concrete becomes sand, gravel and dye. It follows the server's own crafting and stonecutter recipes and stops at what you mine, farm or smelt. Each craft rounds up, and the list shows what's left over. It works in singleplayer and on servers that run Litescape.
- **Download materials as JSON.** Choose **JSON** beside **Copy** for a local file with Minecraft IDs instead of translated names. It follows your swaps, Hide items and Raw materials, without including your inventory. [File format and example](docs/materials.md).
- **Farm test.** In the app, click **Test a farm** and choose a schematic. Pick the AFK spot and the levers to pull, then press **Run test**. A test server in the background fast-forwards the farm and tells you its items per hour and how many milliseconds it adds to every tick. Minecraft can stay closed. See [Farm test](#farm-test).
- **Mob spawning.** A panel marks every block in view the dimension's farm mob could spawn on: a zombie in the Overworld, a zombified piglin in the Nether (torches don't stop those) and an enderman in the End. Handy for spawnproofing a farm. It only sees as far as the view, and it's off while a shader pack is on.
- **Cross-dimension farms.** Connect the parts of a farm that live in different dimensions, like a gold farm on the Nether roof and its storage in the Overworld. The Portals panel shows where every portal really leads, by the game's own rules, and flags the ones that would send your items somewhere else.
- **Sharing.** Click Share and other players with the mod can follow along. It's opt-in per placement. Only the owner or an op can unshare. Share a placement over one of your own shares and the two become one, so nobody sees the same spot listed twice. When several players share the same build at the same spot, the list shows it as one row with every owner, and the row opens to each player's share.
- **Export as web page.** Send a build to someone without the mod. It saves one `.html` file that opens by double-click in Chrome, Firefox or Safari, with no Minecraft, server or internet, and shows the build in the same viewer: layers, Order mode, hover and the materials list. Reopen the same HTML file in the same browser at the same location to keep your material ticks. Each new export starts unchecked, even if you export the same build again. Older pages keep their existing ticks. A house-sized build comes to about 0.6 MB, most of it the viewer. Over 10 MB it warns you, and it won't make a file over 100 MB.
- **Live Cloud links (pilot).** A dedicated server operator can approve one shared placement. Its owner can then publish a read-only link that keeps showing progress after they leave. [Setup, privacy and stopping a link](docs/live-publishing.md).
- **Share requests.** Someone shares with you, you Accept or Deny. The server remembers. You can hide it again later.
- **Notifications.** While you're in Minecraft, a system notification says when a share request arrives, when the owner updates a schematic you accepted, or when the build you have open is finished. Click one to jump to that view. On in the app, off in a browser until you turn them on in Settings → Notifications.
- **Access control.** Everyone, only the players you pick, or only you (the default). The server enforces it. In Your placements, check who can see your build beside Shared. Open the placement and use Access to change it.
- **Construction zones.** In a live shared build, the owner or an operator can pick two opposite blocks, name the box and assign its crew. Both corners count. Focus your zone to see its bounds, progress, mistakes and remaining materials. Locate it in Minecraft to highlight the boundary for two seconds. The outline stays on the block edges as it fades. Press <kbd>K</kbd> to replay it, or <kbd>Y</kbd> with BuildPrint installed so it keeps its own <kbd>K</kbd> shortcut. Under Controls → Litescape you can bind the outline toggle or change the replay key. If you installed BuildPrint later and Minecraft kept your previous key, reset **Locate focused construction zone** there. If nothing appears, show the HUD and travel to a corner in the displayed dimension. All corner chunks must be loaded and at least one corner must be within render distance.
- **Load in Litematica.** One click drops a shared schematic into your game at its coordinates, chests and hoppers included.
- **Surroundings.** In singleplayer, choose **Preview surroundings** on your placement to see nearby loaded chunks without sharing. Move closer and pick the radius again to refresh, or choose **None** to clear it. **Surroundings to share** sets the separate radius for the server snapshot when you share. Snapshot the land 8, 16 or 32 blocks around the build so it doesn't float in the void. Greyed out by default.
- **Contributors.** Who placed how many matching blocks, with their Minecraft face. Buckets, pistons and `/fill` don't count. We checked for cheaters.
- **Who's here now.** A shared build's view shows the heads of the players inside it, where they stand and where they look, updated about once a second. Hover a head for the name. Each player turns it on per build with "Show others where I am in this build" (off by default), and only people who can see that build see them. Your own head always shows in your views, from your game, so it works in singleplayer too and helps with <kbd>N</kbd>.
- **Notes on blocks.** Pin short notes to blocks, like "the clock goes here" or "this chest needs a comparator". They show as numbered markers in the 3D view and as a list in the side panel; click one to fly there. A marker hides when its block is out of sight or sliced away. On a shared schematic only its owner or an op writes them and everyone who can see it reads them; on your own selection and placements they stay in that browser, and sharing the placement takes them along. Anyone can tick a note done for themselves, like a material. Up to 50 notes of 200 characters each.
- **What changed.** When a shared build differs from the copy you opened before, its view gets a "What changed" panel. It outlines the added, removed and changed blocks in green, red and amber, sums up the change per material (+64 Stone Bricks, −12 Oak Stairs), and <kbd>N</kbd> steps through the changes while the outlines show. A build that moved is compared from its corner, and one that grew or shrank in place by position. One that moved and changed size gets only the material summary. You only see changes since a version you opened yourself. On your computer, **State changed** highlights edits such as repeater delays separately in blue for plans up to 1,024 sections and 8,192 palette entries each. Larger plans and paired phones group these with other changes. Unknown blocks prevent comparison. **Build progress** checks the world separately.
- **Many servers.** The switcher remembers every server you've joined, per Minecraft account.
- **Shader packs.** Iris and OptiFine packs, rendered in WebGL 2 (see below).
- **More than one window.** In the app, File > New Window (<kbd>⌘N</kbd>, <kbd>Ctrl+N</kbd> on Windows and Linux) opens another viewer window, so the 3D view can sit on one monitor and the materials or a second build on the other. <kbd>⌘</kbd>-click a view in the sidebar, or pick it in the command palette with <kbd>⌘Enter</kbd>, to open it in its own window. Each window keeps its own view, server and panels. Theme, language and hidden shares apply to all of them. A window with unsaved notes or temporary block replacements waits to switch languages. Finish your notes and reset the replacements, then click Reload under Settings > Language. Up to four at once, since each one draws its build on the graphics card.
- **Phone or tablet.** Keep the materials list and build progress on a second screen while Minecraft is full screen. Turn it on in Settings → Phone or tablet and scan the QR code. The phone can look but not change anything. Off until you turn it on; see [Privacy and security](#privacy-and-security).
- **PNG screenshots.** Press <kbd>S</kbd> and choose 1080p, 2K QHD or 4K UHD. Preview the current aspect ratio, 16:9, 9:16 or square. Orbit, pan and zoom to frame the shot. The gray area stays out of the PNG.
- **Viewer things.** Layer slicing, hover to identify a block, click to isolate a material, turntable and build timelapse videos, a <kbd>⌘K</kbd> command palette, light and dark themes, and 10 languages, with blocks and items named as the game names them.

Type `/litweb` in game, click the link in chat, or bind **Open Litescape** under Controls → Key Binds. Use `/litweb browser` to open the viewer in your web browser even when the desktop app is installed.

The [wiki](https://github.com/GA16-24/Litescape/wiki) has step-by-step guides, every server setting and command, and answers to common problems.

## Install

Get the Litescape app. It finds your Minecraft instances, installs the mod and its dependencies, or makes you a ready-to-play instance.

```sh
brew install --cask GA16-24/tap/litescape   # macOS and Linux
```

On Windows, run the `.exe` from the [releases page](https://github.com/GA16-24/homebrew-tap/releases) (`win-arm64` on ARM). Linux without Homebrew: grab the `.AppImage`, `.deb` or `.rpm` there.

Hover over the update button at the top right of the launcher or focus it with Tab to see the available version and release notes. You can also choose **Check for Updates…** in the app menu. Click the download arrow once to start. The ring tracks progress and the × cancels. After verification, click the same button to review installation or choose **Later** and return before quitting. Save your work, close viewer and farm windows and stop the test server before installing. Updating the app leaves installed mods alone.

- **Mac**, including Homebrew: run the app from a writable Applications folder. macOS may ask for approval in Privacy & Security. If it declines, the current app stays in place. If the update won’t start after handoff, you can recover **Litescape (previous).app** from Trash. If macOS couldn’t move it there, look in the hidden `.litescape-*` folder beside the app.
- **Windows, Debian and RPM:** finish in the system installer and reopen Litescape.
- **Linux AppImage:** a writable standalone copy can restart in place. If the new app fails to start, open the backup AppImage left beside it. You can delete the backup after a successful restart. Keep the downloaded filename for a standalone copy. The name `Litescape.AppImage` is reserved for Homebrew. For a Homebrew-managed copy, use `brew upgrade --cask GA16-24/tap/litescape`.

Older versions whose Download button opens a browser need one more regular install or package manager upgrade to get the updater.

On startup and when you return, Litescape checks the Minecraft Launcher, Prism (including additional libraries), MultiMC, PolyMC, Modrinth App, CurseForge, ATLauncher, GDLauncher Carbon, HMCL and PCL2. It can also recognize some running games from local Java working directories or native library paths. It never reads process arguments. Refreshing the list leaves your mods alone.

Missing a game? Choose **Search library…** to check up to four levels of a folder for this session, or **Add instance folder…** to remember one game. Deep, relocated or locked folders can be missed. Check the version and loader before installing. A cached version alone cannot confirm compatibility.

Click **Install** next to a compatible instance to install or update Litescape, then start the game from it. Install pulls Fabric API, MaLiLib and Litematica if they're missing. If Modrinth limits downloads, the app retries each request up to twice within a minute. It works on Fabric with Minecraft 1.21.1 to 26.3 and installs the jar built for that version. "Create Litescape instance" makes a launcher profile with everything in it; close the Minecraft Launcher first or it may overwrite the profile.

The app opens schematic files too: Litematica's `.litematic`, WorldEdit's `.schem` and the structure `.nbt` files that structure blocks, datapacks and Create save. Click **Open a schematic** or press <kbd>⌘O</kbd> / <kbd>Ctrl+O</kbd> to view a build in 3D and check **Materials** without starting Minecraft or installing the mod. You can also double-click one, pick Litescape under "Open With", or drop one or more files on Litescape’s waiting screen, viewer or Dock icon. The app never moves or changes the files you open. After swapping materials in a `.litematic`, "Save as a new file…" in the "Replaced in this view" panel writes the result to a new file you name, with chests, signs and other block entities following their blocks; Litescape refuses to save over the file you opened. `.schem` and `.nbt` files can be swapped in the viewer but not saved. In the app, a file's container contents aren't checked, so any swap that would change a block entity's kind (other than between chests, trapped chests and barrels) is refused.

Choose **Compare schematics** on the home screen or in the **File** menu. Pick the original file first, then its revision. A separate read-only window shows block and state changes at saved schematic coordinates. It compares the files on disk, leaving unsaved edits in your current window alone.

Nothing installed? [litescapemc.pages.dev/view](https://litescapemc.pages.dev/view/) opens the same files in your browser, up to 64 MB each. It draws them with Litescape's own textures, or with your game's if you pick its `.jar` there. Blocks it doesn't know, such as a mod's, show as plain cubes. Different builds with the same filename get short codes in the sidebar and keep separate notes and ticks. If the browser has older notes or ticks that could belong to either build, open the right one. Under **Move older notes and ticks to this build**, choose the entry by its first note or tick and the file's modification time.

The macOS build isn't notarized yet. The cask clears the quarantine flag. If you use the `.dmg`, allow it under System Settings → Privacy & Security.

### Without the app

One jar per Minecraft version, both sides. Drop it in `mods/` yourself.

| Where             | Needs                                                                                                                                                                                                           |
| ----------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Client            | Fabric Loader 0.20.1+, Fabric API, Litematica (and MaLiLib) or BuildPrint 0.1.46, this mod                                                                                                                      |
| Server (optional) | Fabric server with the [jar from Modrinth](https://modrinth.com/mod/litescape) and [Fabric API](https://modrinth.com/mod/fabric-api) in `mods/`. No Litematica needed. See [Server settings](#server-settings). |

There's one jar for each Litematica release line. Pick the one for your Minecraft version:

| Jar ends in | Minecraft              |
| ----------- | ---------------------- |
| `+1.21.1`   | 1.21.1                 |
| `+1.21.2`   | 1.21.2, 1.21.3         |
| `+1.21.4`   | 1.21.4                 |
| `+1.21.5`   | 1.21.5                 |
| `+1.21.6`   | 1.21.6, 1.21.7, 1.21.8 |
| `+1.21.9`   | 1.21.9, 1.21.10        |
| `+1.21.11`  | 1.21.11                |
| `+26.1`     | 26.1, 26.1.1, 26.1.2   |
| `+26.2`     | 26.2                   |
| `+26.3`     | 26.3                   |

The jars before 26.2 are about 20 MB, because they carry the shader compiler (LWJGL's shaderc and SPIRV-Cross) that newer Minecraft ships itself.

Without the server part, the client reads whatever chunks it has loaded and tells you how much of the area that covers.

## Farm test

Click **Test a farm** on the app's waiting screen, or use the app menu (<kbd>⌘⇧F</kbd>). The window lists the `.litematic`, `.schem` and `.nbt` files in each instance's `schematics` folder (where Create keeps its schematics too) and in WorldEdit's `config/worldedit/schematics`. Use **Open file…** or drop a file on the Farm Test window to test another build. If you change languages in the other viewer, Farm Test keeps your setup and uses the new language next time it opens. Pick one and the Farm test panel asks for:

- **AFK spot.** Click Choose in 3D, then the block you'd stand on. A stand-in player waits there so mobs spawn and despawn like they would around you. Leave it empty for farms that don't need you nearby. If something is in the way, the app marks it red and names it.
- **Levers and buttons.** Click Choose in 3D, then each one to use. The test pulls or presses each once, after the farm is built.
- **Containers to keep full.** For farms that need feeding, like a furnace array: click Choose in 3D, then the chests, barrels or hoppers to fill, and pick an item for each, such as raw iron or coal. Each pick gets a numbered label in the 3D view that matches its row. The test tops them up all the time.
- **Run for** 10 minutes, an hour or a day of game time, plus the dimension and biome to test in.

Press **Run test**. The first run downloads the server from Fabric and Mojang, and Fabric API from Modrinth, which takes a minute. After that, Litescape on that server pastes the farm into an empty world, pulls your levers and fast-forwards with `/tick sprint`. An hour of game time takes under a second for a simple farm and up to about 20 seconds for one full of mobs. You get what the farm's chests and hoppers collected, per hour, and the **server cost**: how many of the 50 milliseconds a tick may take the farm adds. With furnaces, smokers or blast furnaces in the build, you also see how many items they smelted per hour and how close that is to their top speed. If your server's ticks already take 45 ms, a farm that adds 6 will make it lag.

What it can't do yet: containers you don't keep full start empty, block data like a spawner's mob isn't copied, mobs and minecarts in the schematic are left out, and there's no terrain around the farm, so mob farm rates are a best case. The cost is measured on your computer, not your server's.

The app learns how blocks look from the mod. Before your first farm test, open a world in Minecraft 26.3 with Litescape and give it a few seconds to save the block models.

## Test server

The farm test runs on it, and you can use it yourself: open **Test server** from the waiting screen or the app menu (<kbd>⌘⇧S</kbd>). It's a Fabric server with Litescape and Fabric API and an empty world, listening on `127.0.0.1` only, so nobody else can join. Join it at `localhost`. The window shows the server's tick time, ticks per second and memory, buttons for day, clear weather, `/tick sprint 1d` and freezing ticks, and a console for any other command. It runs Minecraft 26.3, the newest version the app has a jar for, and needs Java 25, which the app takes from your launcher once you've started Minecraft 26.3 there, or from `JAVA_HOME`. Open folder shows the world and `server.properties`. Quitting the app saves the world and stops the server.

## Shader packs

Open the Shaders tab or press <kbd>V</kbd>. Packs come from your Iris `shaderpacks` folder; with none, the tab downloads popular ones from Modrinth. Pack settings, profiles and sliders are all there. Time of day, weather and resolution are under Scene.

Tested: Complementary Reimagined and Unbound, BSL, MakeUp Ultra Fast, Sildur's Vibrant, Solas, Super Duper Vanilla, Bliss. Photon runs, but its sky comes out black.

The mod preprocesses a pack like Iris does, compiles it with glslang, converts it with SPIRV-Cross, and the page runs the pass chain in WebGL 2. A browser isn't a GPU, so: no compute or geometry shaders, terrain only (no entities, clouds or particles), biome is always plains, and LabPBR maps aren't loaded yet.

## Server settings

`config/litweb-server.properties` appears on first start.

| Key                     | Default    | Meaning                                                                                                                    |
| ----------------------- | ---------- | -------------------------------------------------------------------------------------------------------------------------- |
| `region-read`           | `ops`      | Who may read areas for the selection view (`ops`, `everyone`, `none`). Others use their loaded chunks.                     |
| `shared-progress`       | `everyone` | Who may request progress on shared schematics. Set `ops` if you worry about scouting.                                      |
| `max-shared-per-player` | `20`       | How many schematics one player can share at once.                                                                          |
| `terrain-capture`       | `ops`      | Who may include surroundings (`ops`, `everyone`, `none`). They can reveal ores and bases.                                  |
| `terrain-max-margin`    | `32`       | Max blocks of surroundings, up to 64.                                                                                      |
| `player-positions`      | `everyone` | Who may show others where they are in a shared build (`ops`, `everyone`, `none`). Each player still turns it on per build. |

Shares live in `<world>/litweb/`. Player requests can only read loaded chunks. The [live publishing pilot](docs/live-publishing.md) is off by default. Only its scheduled progress check can also read saved, complete chunks inside an operator-approved placement. It never generates terrain or keeps chunks ticking.

## Privacy and security

The web server listens on `127.0.0.1` and rejects any `Host` or `Origin` that isn't the local page, so other websites and other computers can't read your world.

Phone and tablet access is the one exception. It stays off until you turn it on in Settings on the computer itself, and it's off again the next time Minecraft starts unless you choose to keep it on. While it's on:

- A second listener opens on your computer's local network address, like `192.168.1.20`, and nowhere else. It only answers devices with a private or link-local address that ask for that exact address.
- Every request needs the pairing code from the QR code. It's 256 random bits and changes each time you turn access on. After the scan the phone keeps it in a cookie that page scripts can't read. Ten wrong codes turn access off.
- A paired device sees what the viewer shows on your computer: your selection, placements and the schematics shared with you, their build progress, materials, chest contents, sign text and notes pinned to blocks, what's in your inventory, your player name, the servers you've joined with their addresses, and who's online. It can't share or unshare, answer share requests, load into Litematica, edit notes, access or substitutes, or touch shader packs or settings. The mod refuses those requests itself; the page also hides the buttons.
- It's plain HTTP, so it isn't encrypted. Anyone on the same network who can capture traffic, such as on café, school or other shared Wi-Fi, can read the pairing code and see what the phone sees, including where you stand in the world, until you turn access off. Turn it on only on a network you trust. Anyone who sees the QR code can pair too.
- Turning it off in Settings closes the listener at once. Your computer may ask whether Java can accept incoming connections; allow it on private networks.

The game server always knows where you stand, but it shows other players where you are in a shared build only if you turned on "Show others where I am in this build" for that build, and only to players who can see it, about once a second while they have it open: your name, your position to a tenth of a block and which way you look. It leaves you out when you're more than 8 blocks outside the build, in another dimension, in spectator mode, invisible, or hidden with the Vanish mod. The share list tells other players nothing about who turned it on. Your own head in your views comes from your game and never goes through the server. Exported pages never show anyone. A paired phone shows the heads but can't turn the switch on or off.

Notes pinned to a shared build are kept on the server with the share, in `<world>/litweb/`, and go to everyone who can see it and to their paired phone, the same as sign text in the build. The server takes plain text only, 200 characters at most, and the viewer never reads a note as HTML. Notes on your own selection or placements stay in that browser until you share the placement.

The server saves up to 32 zones per build with names up to 48 characters and up to 16 players each. Assigning a player never grants access. Owners and operators see all assignments. Other players receive only their own zones. Focus stays on your computer and clears on disconnect. Layer and Order follow the focused zone. Choose Whole build to restore the previous view. A zone moves with an identical copy in the same dimension. Replacing the layout, changing its blocks on upload, changing dimensions or merging overlapping builds clears the zones. In-place material swaps keep them.

The server switcher keeps copies of what you opened in `~/.litescape/<your player UUID>/`. Other accounts on the computer can't see them. It also keeps the copy before that when a share changes, for the "What changed" panel; nothing about it leaves your computer. Copies are deleted once the build is unshared or you lose access and you next visit that server. Removing someone's access doesn't un-download what they already have.

An exported web page holds the build's blocks, its name, what its containers hold, the viewer's code, and the game's names for the blocks and items in it and the block textures the build uses, both as the resource pack you view it with has them. Those textures are Minecraft's or the pack's own PNG files, so send the file to friends, not to a public download page, and respect your resource pack's license. It has no world coordinates (positions count from the build's corner), no player names, UUIDs or skins, no contributors, no schematic author, no server name or address, and not the land captured around the build. Items in containers are named after their kind, since a custom name can be one a player typed, and sign text stays out for the same reason. Entities go in as their kind and the ids of the items they hold, never their names or UUIDs; the viewer, the phone view and shared schematics get the same. World coordinates and designer notes go in only if you switch them on in the export dialog, which lists what the file contains before you save it. Notes pinned to blocks go in as plain text while "Notes on blocks" is on there: it starts on for your own notes and off for a share someone else owns.

The Shaders tab asks Modrinth for icons and download counts, and downloads the pack you pick. The desktop app asks GitHub for its newest release when it opens, at most once a day, so it can tell you an update is out. When you request an update, it checks the release in both project repositories and downloads the matching package from GitHub. Notifications are made on your computer from what the page already has, and shown by your browser or operating system. The link-sharing survey on our website keeps weekly totals of page loads and first votes per load, grouped by the link you followed (export, door or other). It stores nothing about you or your build. A schematic file you open on our website is read in your browser and never uploaded. Nothing else leaves your computer.

## Limits

- Views in game, of placements and of shares, max out at 16,777,216 blocks (256×256×256), air included: the game holds one entry for every position of them, and shares cost memory on other people's servers. Bigger builds open from their file in the desktop app. World reads max out at 4,194,304 because they run on the game thread, so big schematics get small margins.
- Schematic files open up to 1,024×1,024×1,024 when their blocks fit in the 16×16×16 sections a device has room for. Sections that are all air don't count. Each section that holds a block takes 8 kB, so a flat build needs 16 times what a cube of the same size does. The desktop app takes 65,536 sections, enough for any flat build of up to 4,096×4,096 or a city of 1,024×384×1,024 with sky above it. The website reads up to 32,768 on a computer and 16,640 on a phone, but there the faces it can draw stop flat builds sooner: at about 2,000×2,000 on a computer and 1,000×1,000 on a phone. The website also stops at files of 64 MB or that unpack to more than 256 MB. Spawn marks and shader packs work up to 134,217,728 blocks with the air in the app and 33,554,432 on the website. Exported web pages and farm tests go up to 16,777,216.
- The app opens Litematica `.litematic`, WorldEdit/Sponge `.schem` (Sponge versions 2 and 3) and structure `.nbt` files up to 256 MB. A structure with several palettes, like a shipwreck's variants, shows the first. A structure lists each of its blocks, so it tops out at about 10 million listed blocks, air included when the structure block saved it. Old MCEdit `.schematic` files with numeric block ids don't open.
- Bells, conduits, decorated pots and a few other blocks the game draws with its own renderers show as outline boxes. Banners show their base color without patterns. Signs show their front text only, and not with a shader pack or in the desktop app's file viewer.
- Entities aren't drawn while a shader pack is on, and the desktop app shows armor stands without their gear.
- Biome tint is sampled once at the center.
- The selection view refreshes when the selection changes or on <kbd>R</kbd>, not on edits inside it.

## Development

```sh
./gradlew build                       # one mod jar per Minecraft version in build/libs/
./gradlew :26.3:runClientGameTest     # boots the real client and tests the whole thing
./gradlew :1.21.6:productionTest -Ptest_minecraft=1.21.7 --configure-on-demand  # test the 1.21.6 project's release jar in a 1.21.7 client and boot a server
node web-dev/serve.mjs                # web app on :8194 from the game test's fixtures
./gradlew :26.3:shaderDev -Ppacks=<folder>  # shader API on :8195 without Minecraft
node web-dev/expr.test.mjs            # custom-uniform expression tests
node web-dev/ui-tokens.test.mjs       # colors, font sizes and radii stay on the tokens
cd desktop && npm ci && npm start     # desktop app (run ./gradlew build first)
node --test desktop/*.test.mjs
```

A desktop app run from source keeps its instance folders, opened schematics and test server in its own `Litescape Dev` app data folder (`~/Library/Application Support/Litescape Dev` on macOS), so it never touches the installed app's. `npm start -- --user-data-dir=<dir>` uses `<dir>` instead.

`/dev?mode=offline|noworld|empty|full` switches the dev page between states. `PROBLEMS=40 node web-dev/serve.mjs` turns 40 placed blocks into problems, and `/dev?fix=3` fixes the third one, for checking the problem walk. `/dev?event=changes` (with `&kind=moved`, `apart` or `many`) gives the shared cottage an earlier copy for the "What changed" panel. The web app is plain ES modules with vendored three.js r170. No build step.

To release the desktop app, bump `version` in `desktop/package.json`, merge, and push a `desktop-v<version>` tag. See [CONTRIBUTING.md](CONTRIBUTING.md) for the rest.

## Thanks

[T3 Code](https://github.com/pingdotgg/t3code) was the reference for the viewer's look, themes and command palette. We copied their homework and they know it.

[Online3DViewer #13](https://github.com/kovacsv/Online3DViewer/issues/13) inspired saved views. [ThatOpen/engine_components #725](https://github.com/ThatOpen/engine_components/pull/725) highlighted why the camera position and orbit point both matter.
