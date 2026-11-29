# Viewer

The Litescape viewer runs in your browser or inside the desktop app. It uses the textures and models from your active Minecraft resource packs, with grass and foliage colours taken from the biome at the center of the view. Blocks drawn by special renderers (such as chests, signs, and beds) render as outline boxes using their particle texture.

## Camera and mouse controls

| Action                     | Control                                               |
| -------------------------- | ----------------------------------------------------- |
| Orbit around the build     | Left-drag                                             |
| Pan sideways or vertically | Right-drag                                            |
| Zoom in or out             | Scroll wheel                                          |
| Inspect a block            | Hover over it                                         |
| Isolate one material       | Left-click a block                                    |
| Show all materials again   | Click empty space, click surroundings, or press `Esc` |

Press `F` (or click **Fit to view** in the top bar) at any time to re-center the camera on the blocks currently shown. If you have filtered to remaining blocks, problems, one layer, or one isolated material, `F` frames just those blocks. Captured surroundings are ignored when framing so the build stays centered.

The `N` compass indicator in the bottom corner rotates as you orbit so you can keep track of North.

## Hovering blocks and container contents

Point at any block in the 3D view to outline it and open a hover card showing:

- Block name and texture icon
- Block state properties such as `facing=east` or `delay=3` (`waterlogged=false` is omitted to reduce clutter)
- World coordinates (`X, Y, Z`)
- Build status on placements and live shared schematics
- Container contents (up to 9 stacks with item counts and icons) for Litematica placements and shared schematics that include placement data
- Capture age if you are hovering a block from captured surroundings

## Isolating and searching materials

The **Materials** panel on the right lists every block type in the build with its icon and count.

- Without live build progress, each row shows the total block count plus its equivalent in shulker boxes (1,728 blocks), stacks (64 blocks), and loose items.
- With live build progress, rows are sorted by how many blocks are still missing, showing `X of Y placed`, a small progress bar, and `N left` (or a checkmark when done).
- Hovering a row in the Materials list dims every other block type in the 3D view so you can spot where that material goes.
- Clicking a row (or clicking a block in the 3D view) isolates only that material and frames it. Click the row again, click empty space, or press `Esc` to restore all blocks.
- Up to 300 materials display at once. Use the **Filter N materials** box at the top of the panel to narrow the list by name.
- Click **Copy** in the Materials header to copy the entire material list to your clipboard as tab-separated text (`Name`, count or remaining, and stacks or placed/total).

## Overview panel

The **Overview** section in the Details tab summarizes the open view:

- Size (`X×Y×Z`), total non-air block count, Origin coordinates, and Y-level span
- Equivalent portal coordinates: Overworld views show `In the Nether` (`X ÷ 8, Y, Z ÷ 8`) and Nether views show `In the Overworld` (`X × 8, Y, Z × 8`)
- Biomes inside the build box, sorted by how much of the box each biome covers (read from your loaded chunks when viewing the dimension you are currently in)
- Author saved in the schematic metadata, if present
- For shared schematics: **Shared by**, **Visible to** (when you can't change who sees it), **Dimension**, and when it was shared

## Layer modes

The bar on the right side of the 3D view switches between four modes. Click a mode or press `L` to cycle through them:

| Mode  | What it shows                                                        |
| ----- | -------------------------------------------------------------------- |
| All   | The entire build from bottom to top.                                 |
| Up to | Every layer from the bottom of the build up to the selected Y level. |
| Layer | Only the single horizontal slice at the selected Y level.            |
| Order | Survival build order, walking through the build one stage at a time. |

In **Up to** and **Layer** modes, drag the slider or press `↑` and `↓` to move up or down one Y level. Pressing `↑` or `↓` while in **All** mode switches straight to **Up to** mode. The floor grid follows the bottom of the visible slice.

### Survival build order (Order mode)

**Order** mode splits a schematic into stages you can build in survival, so redstone and fluids don't go in before the blocks around them.

Each stage groups blocks of one category at one Y level. Earlier stages appear solid, the current stage appears as ghost blocks inside a blue wireframe box, and later stages are hidden. A card beside the layer bar shows the stage number, Y level, category, up to 8 materials needed for that stage with counts, and any warnings.

Litescape orders blocks through five phases from bottom to top:

1. Regular blocks, then attached blocks (torches, ladders, doors, signs, banners, carpets, rails, pressure plates, buttons, levers, wall skulls, hanging signs, tripwire hooks, cocoa) after the block they hang on, and gravity blocks (sand, gravel, anvils, concrete powder, dragon eggs) after the block below them.
2. Activating redstone parts (observers, pistons, sticky pistons, redstone dust, repeaters, comparators, redstone torches, redstone blocks, dispensers, droppers, TNT, crafters).
3. Water sources, once the blocks beneath and around them are in place.
4. Plants that need water (sugar cane, lily pads, kelp, seagrass).
5. Lava sources last, so water does not flow onto a lava source and turn it into obsidian.

Blocks that the game places automatically are skipped from the steps: air, structure void, light, bubble columns, piston heads, upper halves of two-tall blocks, bed heads, and flowing water or lava.

If a shared schematic has captured surroundings, those terrain blocks count as already-placed support you can build against.

When you switch to Order mode on a placement or live shared schematic that has build progress, Litescape jumps automatically to the first stage with a block that is missing, wrong, or in the wrong orientation or state. A stage whose only problem is a wrong redstone setting (purple) doesn't count, so check the Build progress panel for those. Use the slider or `↑` and `↓` to step forward and back between stages.

Order mode shows warning banners on the stage card when a stage needs extra care:

| Stage contains  | Warning                                                                                                     |
| --------------- | ----------------------------------------------------------------------------------------------------------- |
| Redstone parts  | Observers, pistons, or other redstone parts can fire as soon as you place them. Check what they face first. |
| Water sources   | Water goes in once the blocks under and around it are placed, so it does not flow over the build.           |
| Lava sources    | Lava goes in after the water, because water flowing onto a lava source turns it into obsidian.              |
| Floating blocks | Some blocks have nothing to place against yet. Put temporary blocks next to them.                           |
| Falling blocks  | Some gravity blocks have nothing under them. Put temporary blocks there.                                    |

Order mode does not plan scaffolding or walking routes.

## Command palette

Press `⌘K` (macOS), `Ctrl+K` (Windows and Linux), or `?` to open the command palette, or click **Search** in the sidebar.

Type to filter and jump to:

- Your area selection, local placements, and shared schematics
- Remembered servers (to switch servers without opening the dropdown)
- Viewer commands (layer modes, block filters, ghost toggle, fit to view, reload, screenshot, copy material list)
- Shader controls (toggle shaders, pick an installed pack, switch profiles, jump to Sunrise, Noon, Sunset, or Midnight)
- Sharing actions for the open placement
- Themes and languages

Use `↑` and `↓` to highlight an entry, `Enter` to run it, and `Esc` to close.

## Screenshots

Press `S` or click the camera button in the top bar to download a PNG screenshot named after the view. The saved image is centered on the whole 3D view, even when the details panel is open, and works with shader packs on or off.

## Themes, languages, and settings

Click **Settings** at the bottom of the sidebar to open viewer preferences:

- General: toggle the sidebar and details panel, pick your display language, open the Shaders tab, or click **Show all** to bring back views you hid from the sidebar.
- Appearance: choose **System** (follows your computer's light or dark mode), **Light**, or **Dark**. Saved per browser.
- Keyboard shortcuts: a quick reference of viewer shortcuts.

Litescape supports 10 languages and starts in your browser's language by default:

| Language           | Code    |
| ------------------ | ------- |
| English            | `en`    |
| Deutsch            | `de`    |
| Español            | `es`    |
| Français           | `fr`    |
| 日本語             | `ja`    |
| 한국어             | `ko`    |
| Português (Brasil) | `pt-BR` |
| Русский            | `ru`    |
| 简体中文           | `zh-CN` |
| 繁體中文           | `zh-TW` |

Changing the language reloads the page. If you use a shader pack that includes matching Minecraft `.lang` files, pack option labels use the same language.

## Keyboard shortcuts

| Key                    | Action                                                             |
| ---------------------- | ------------------------------------------------------------------ |
| `F`                    | Fit visible blocks to view                                         |
| `R`                    | Reload the open view                                               |
| `S`                    | Save a PNG screenshot                                              |
| `V`                    | Turn shader packs on or off                                        |
| `G`                    | Show or hide missing-block ghosts (with build progress)            |
| `L`                    | Cycle layer modes (All, Up to, Layer, Order)                       |
| `↑` / `↓`              | Move layer up or down, or step between stages in Order mode        |
| `PageUp` / `PageDown`  | Move layer up or down                                              |
| `1`                    | Filter: show all blocks (with build progress)                      |
| `2`                    | Filter: show remaining blocks (with build progress)                |
| `3`                    | Filter: show problems only (with build progress)                   |
| `⌘K` / `Ctrl+K` or `?` | Open command palette                                               |
| `⌘B` / `Ctrl+B`        | Toggle sidebar                                                     |
| `I`                    | Toggle details panel                                               |
| `Esc`                  | Clear material isolation, stop Farm Test picking, or close dialogs |
