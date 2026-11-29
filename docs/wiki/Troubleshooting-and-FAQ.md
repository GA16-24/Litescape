# Troubleshooting and FAQ

## Viewer and connection

### The viewer does not start, or `/litweb` does not exist

Check two things in your Minecraft log (`logs/latest.log`):

- Neither Litematica nor BuildPrint is installed. Litescape requires at least one of them on the client and disables its web viewer if neither is present.
- All 10 local ports (`8723` through `8732`) are already in use by other programs or Minecraft instances. Close extra instances and restart the game.

### The browser says "Can't reach Minecraft"

The viewer web page is served directly by the Litescape mod inside Minecraft. Start Minecraft in an instance with Litescape installed and the page reconnects automatically once the game loads.

If you started a second Minecraft window, it may be listening on port `8724` (up to `8732`) instead of `8723`. Run `/litweb` in game to open the right port.

### Why did my Area Selection not update after I placed or broke blocks?

The Selection view automatically reloads when you move or resize the selection box corners in game, not when blocks change inside it. Press `R` (or click **Reload** in the top bar) to re-read the blocks.

### Why does my selection say "X% loaded" or show missing chunks?

Either the server does not run Litescape, or `region-read` in `config/litweb-server.properties` is set to `ops` (the default). Without server region-read permission, Litescape reads only the chunks your client currently has loaded. Walk closer to the missing chunks in game and press `R`, or ask a server admin to change `region-read` if appropriate.

Even with server reads enabled, the server only reads chunks that are already loaded and caps reads at 4,194,304 blocks so it cannot stall the server thread.

### Why do chests, signs, and beds look like plain boxes?

Blocks drawn by Minecraft's special block-entity renderers (chests, signs, beds, banners, and similar blocks) have no static baked block model, so Litescape draws their outline box using their particle texture.

## Sharing and multiplayer

### Why can't I share a placement?

Sharing requires Litescape on the Fabric server as well as your client. Check the bottom of the left sidebar: if it says **Vanilla server: loaded chunks only**, the server does not have Litescape installed.

### I shared a placement, why can't my friends see it?

Every new share starts as **Only you**. Open the placement or shared schematic, scroll to **Access**, and switch it to **Everyone on this server** or **Only people you choose**.

Other players also receive it as a **Share request** first and must click **Accept** before it moves into their main shared list.

### Why can't I move a placement's coordinates or click "Load in Litematica"?

- If moving a Litematica placement fails with a lock error, turn off the placement lock inside Litematica first.
- BuildPrint placements cannot be moved from the web page and do not upload a `.litematic` placement file, so **Load in Litematica** and chest/hopper contents are only available for placements shared from Litematica.
- If two of your overlapping shares merged and the newer upload did not cover the entire merged bounding box, the `.litematic` placement file is dropped so nobody loads a partial copy.

### Why is a player missing from "Add a player by name" under Access?

You can only pick players who are currently online on the server or who have already contributed blocks to that schematic. Wait until they join the server to add them.

### Why are some blocks not counting toward Contributors?

Contributor counts only track blocks a player places by hand after the schematic was shared, and only when the placed block matches the schematic's block at that spot. Each spot is credited once, so breaking and re-placing a block does not count it again. Blocks placed before sharing, water or lava buckets, pistons, dispensers, and `/fill` commands do not count. Updates are saved and pushed every 5 seconds.

### Why are some Surroundings margin buttons disabled, or why are chunks empty?

- The server only allows margins up to `terrain-max-margin` (default `32`, max `64`), and total volume (schematic plus margin) cannot exceed 4,194,304 blocks. Large schematics can only use smaller margins.
- Surroundings only capture chunks loaded on the server at that moment. Walk near the unloaded areas in game and click **Recapture**.

### Why does the Portals panel say "Only loaded chunks were checked"?

Checking portals in unloaded chunks reads the server's on-disk portal index. To avoid leaking other players' hidden portals, only players allowed by `region-read` (operators by default) or solo singleplayer hosts check the full index.

## Desktop app and Farm Test

### Farm Test says "Start Minecraft with Litescape once, so the app learns how blocks look"

Farm Test draws blocks from a copy of their models and textures that the mod saves while Minecraft 26.3 sits on the title screen. Start Minecraft 26.3 with Litescape installed once, wait briefly on the title screen, then reopen or reload the schematic in Farm Test.

### Test Server or Farm Test says it needs Java 25

The built-in Test Server runs Minecraft 26.3, which requires Java 25. Start Minecraft 26.3 once in the Minecraft Launcher, Prism, Modrinth App, or CurseForge so your launcher downloads Java 25, or install Java 25 and set `JAVA_HOME` (or add `java` to your `PATH`).

### macOS says the app cannot be opened or is damaged

The macOS desktop app is not notarized yet. Installing with Homebrew (`brew install --cask GA16-24/tap/litescape`) clears the quarantine flag automatically. If you downloaded the `.dmg` directly, open **System Settings → Privacy & Security** and allow Litescape to open.

### Windows gives a file error when installing or updating the mod

Windows locks `.jar` files while Minecraft is running. Close Minecraft in that instance and click **Install** or **Remove** again.

### "Create Litescape instance" did not show up in the Minecraft Launcher

Close the official Minecraft Launcher completely before clicking **Create Litescape instance**. If the launcher is open, it can overwrite the new profile.

## Shader packs

### "This browser can't run shader packs"

Your browser or GPU driver lacks WebGL 2 or the `EXT_color_buffer_float` extension. Try enabling hardware acceleration in your browser settings, updating your graphics driver, or using a recent Chromium, Firefox, or Safari release (or the Litescape desktop app).

### Shader options are greyed out or effects are listed as unavailable

WebGL 2 has no compute or geometry shaders. Options a pack switches off on macOS are locked in the browser too, such as Colored Lighting and World Space Reflections in Complementary. A shader program that fails to compile is skipped and listed under **Unavailable in the browser**, and the rest of the pack keeps running.

### Why did my mob spawning marks disappear?

Mob spawning marks do not draw while a shader pack is active. Press `V` to turn shaders off while checking spawnproofing.

## FAQ

### Does Litescape send my world or schematics anywhere?

No. Your schematics only travel between your Minecraft client and the Minecraft server you choose to share them on, and the viewer web server only listens on `127.0.0.1`. External requests only occur when fetching shader pack metadata or downloads from Modrinth, fetching player skins from `textures.minecraft.net`, or downloading mod dependencies and server files in the desktop app.

### Can I use Litescape with BuildPrint instead of Litematica?

Yes. Litescape supports BuildPrint `0.1.46` alongside or instead of Litematica. BuildPrint selections and loaded builds appear in the viewer and can be shared to servers. However, moving a placement's coordinates from the viewer, inspecting chest/hopper contents, and clicking **Load in Litematica** on someone else's share require Litematica.

### Can I use Litescape without installing it on the server?

Yes. On servers without Litescape, you still get the 3D viewer, area selections (from your client's loaded chunks), local placement tracking, Order mode, mob spawning checks, and shader packs.
