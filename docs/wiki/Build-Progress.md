# Build Progress

When you open a local placement or a live shared schematic, Litescape compares every non-air block in the schematic against the live world every 2 seconds. A green **Live** chip appears in the top bar while updates are running, and polling pauses automatically while the browser tab is hidden.

For local placements, the client checks blocks in the chunks your game currently has loaded. For shared schematics, the server checks its loaded chunks (if allowed by `shared-progress` in `config/litweb-server.properties`). Area selections and saved copies from offline servers do not track build progress.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="../images/viewer-dark.png">
  <img alt="Build progress in the Litescape viewer showing placed blocks, ghost missing blocks on the roof, and the status breakdown in the Build progress panel." src="../images/viewer-light.png">
</picture>

## Status colours

Each block in the schematic gets one of six statuses. The **Build progress** panel shows the completion percentage, a stacked colour bar, and a clickable count for each status:

| Status                     | Colour in panel | How it looks in 3D          | Meaning                                                                                                               |
| -------------------------- | --------------- | --------------------------- | --------------------------------------------------------------------------------------------------------------------- |
| Placed correctly           | Green           | Normal block                | Matches the schematic's block and block state.                                                                        |
| Still missing              | Slate grey      | Semi-transparent blue ghost | Air or a replaceable block (such as short grass or snow) is at this position.                                         |
| Wrong block                | Red             | Red tint                    | A different block is placed here.                                                                                     |
| Wrong orientation or state | Amber           | Amber tint                  | The right block is placed, but a property differs (for example, upside-down stairs, open trapdoor, or powered state). |
| Wrong redstone setting     | Purple          | Purple tint                 | A redstone component has a functional setting wrong (see below).                                                      |
| Not loaded on the server   | Grey            | Normal block                | The chunk at this position is not loaded, so Litescape cannot verify it yet.                                          |

Hovering any block in the 3D view also shows its status at the bottom of the hover card.

## Wrong redstone setting vs wrong orientation

Litescape colours redstone mistakes that change how a machine works purple, and cosmetic or live-circuit differences amber. A backwards observer or a repeater on the wrong delay then can't hide among upside-down stairs and powered dust.

A block is marked purple (**Wrong redstone setting**) when:

1. The block is a redstone signal source (such as an observer, repeater, comparator, redstone dust, redstone torch, lever, button, pressure plate, tripwire hook, daylight detector, target block, lectern, trapped chest, sculk sensor, or lightning rod), or a hopper, piston, sticky piston, dispenser, dropper, crafter, or rail.
2. One of its functional properties differs from the schematic: facing direction, hopper facing, attachment face, repeater delay, comparator mode, daylight detector inverted state, crafter orientation, the shape of a powered, detector, or activator rail, or redstone dust connection sides.

Live circuit states such as `powered`, `lit`, and `extended` change while a machine runs, so differences in those properties show as amber rather than purple.

## Ready to activate check

If a schematic contains redstone parts or containers, the **Build progress** panel adds a status banner right below the colour legend:

- Green checkmark: `Ready to activate: all N redstone and container blocks are right.`
- Warning icon: `Not ready to activate: X of N redstone and container blocks are missing or wrong.`

This check covers redstone dust, torches, blocks, lamps, repeaters, comparators, observers, pistons, dispensers, droppers, hoppers, crafters, levers, buttons, pressure plates, tripwires, daylight detectors, target blocks, note blocks, rails, slime and honey blocks, sculk sensors, lecterns, TNT, lightning rods, chests, trapped chests, ender chests, barrels, shulker boxes, furnaces, blast furnaces, smokers, brewing stands, composters, jukeboxes, and chiseled bookshelves. Any of those blocks that is missing, wrong, or in an unloaded chunk keeps the banner in the not-ready state.

## Filtering blocks and toggling ghosts

Three filter buttons at the bottom of the **Build progress** panel narrow what the 3D view renders:

| Filter    | Shortcut | Blocks shown                                                                                     |
| --------- | -------- | ------------------------------------------------------------------------------------------------ |
| All       | `1`      | Every block in the schematic, plus captured surroundings if enabled.                             |
| Remaining | `2`      | Everything except correctly placed blocks.                                                       |
| Problems  | `3`      | Only Wrong block (red), Wrong orientation or state (amber), and Wrong redstone setting (purple). |

Switching to **Remaining** or **Problems** automatically re-frames the camera around the matching blocks and hides captured surroundings so errors are easy to spot.

You can also click any row in the status legend to jump to a filter: clicking **Placed correctly** switches to **All**, clicking **Still missing** switches to **Remaining**, and clicking any problem or unloaded row switches to **Problems**.

To hide missing blocks completely (for example, to inspect only what has already been built), switch off **Show missing blocks as ghosts** or press `G`.
