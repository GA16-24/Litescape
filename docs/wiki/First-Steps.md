# First Steps

Once Litescape is installed, start Minecraft and load into a singleplayer world or join a server.

## Opening the viewer

The first time you join a world during a game session, Litescape posts a clickable link in chat:

```text
Litescape: http://127.0.0.1:8723/ (or /litweb)
```

You can open the viewer in three ways:

- Click the link in chat.
- Type `/litweb` in chat.
- Open `http://127.0.0.1:8723/` in any web browser while Minecraft is running.

If you have used the Litescape desktop app on your computer before, clicking the chat link or running `/litweb` opens the desktop app instead of a browser tab. If the app does not respond within 10 seconds (for example, if you uninstalled it), Litescape falls back to opening your browser.

If port 8723 is already taken by another program or a second Minecraft window, Litescape tries ports 8724 through 8732 and prints the port it chose in chat.

## Viewing an area selection

An area selection shows any part of the world around you in 3D without saving a schematic first.

1. In Litematica, hold the tool item (a stick by default) and switch to **Area Selection** mode with `Ctrl` + scroll. If you use BuildPrint, use BuildPrint's area selection instead.
2. Left-click one corner and right-click the opposite corner to define the box.
3. Switch to the Litescape viewer. Your selection appears under **Selection** in the left sidebar and loads automatically.

Whenever you move or resize the selection corners in Minecraft, the viewer reloads the new box after a short pause. Editing blocks inside the box does not trigger an automatic reload; press `R` or click the Reload button in the top bar to refresh the blocks.

## Viewing a schematic placement

Any schematic placement you load in Litematica (or any loaded build in BuildPrint in your current dimension) appears under **Your placements** in the left sidebar.

1. Load a `.litematic` schematic in Litematica and place it in the world as usual.
2. Click its name under **Your placements** in Litescape.
3. The viewer renders the placement using your active resource pack's textures and begins checking your build progress against the live world every 2 seconds.

Placements that are hidden in Litematica or BuildPrint still show in the sidebar with a `hidden in game` note so you can inspect them in the browser.

If you have both Litematica and BuildPrint installed, Litescape lists placements from both mods. For area selections, Litematica's selection takes priority if both mods have one active.

## Layout of the viewer

The viewer window has three main parts:

- Left sidebar (`⌘B` or `Ctrl+B`): connection indicator (`Live` or `Offline`), the server switcher, the search button (`⌘K` or `Ctrl+K`), Share requests, Selection, Your placements, Shared on this server, your player name and dimension, and the Settings button.
- Top bar: breadcrumbs showing the current view, status chips (dimensions, chunk load coverage, live progress, active shader pack), and buttons for Reload (`R`), Fit to view (`F`), Shaders (`V`), Screenshot (`S`), and toggling the Details panel (`I`).
- Right details panel (`I`): two tabs, **Details** (build progress, overview, sharing, notes, connected parts, portals, surroundings, mob spawning, access, contributors, materials) and **Shaders**.

At the bottom of the 3D stage, the layer bar lets you slice vertically or step through the survival build order. The compass badge in the corner rotates to point North as you orbit.

## With and without the server mod

| Feature                               | Singleplayer or server with Litescape                                               | Multiplayer server without Litescape     |
| ------------------------------------- | ----------------------------------------------------------------------------------- | ---------------------------------------- |
| Area selection                        | Reads from server-loaded chunks (if allowed by `region-read`) or your loaded chunks | Reads your client's loaded chunks only   |
| Local placements and build progress   | Works (uses your client's loaded chunks)                                            | Works (uses your client's loaded chunks) |
| Build order, mob spawning, shaders    | Works                                                                               | Works                                    |
| Sharing, access control, contributors | Works                                                                               | Unavailable                              |
| Surroundings and portal checking      | Works                                                                               | Unavailable                              |
| Load shared schematic in Litematica   | Works                                                                               | Unavailable                              |

When a selection covers chunks that are not loaded, a warning chip in the top bar shows the percentage of blocks that were loaded (for example, `74% loaded`). Walk closer in game and press `R` to read the rest.

Next, read [Viewer](Viewer.md) for navigation, layer slicing, and build order, or [Build Progress](Build-Progress.md) to see what the status colours mean.
