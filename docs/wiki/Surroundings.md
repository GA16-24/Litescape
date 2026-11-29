# Surroundings

Surroundings let you snapshot the terrain and nearby builds around a shared schematic so viewers see where it sits in the world instead of floating in an empty void.

Because capturing nearby land can reveal underground ores or bases, the server restricts this feature with `terrain-capture` (default `ops`) and `terrain-max-margin` (default `32`, up to `64`) in `config/litweb-server.properties`. See [Server Settings and Commands](Server-Settings-and-Commands.md).

## Capturing surroundings

When you have capture permission on the server:

1. Before sharing a placement for the first time, pick a distance under **Include surroundings** in the Overview panel (`None`, `8`, `16`, `32`, or `64`, up to the server's `terrain-max-margin`). By default, Litescape selects `16` blocks if that fits within the read cap, falling back to `8` or `None`.
2. Click **Share to server**.

To add, change, recapture, or remove surroundings on a schematic you already shared:

1. Open the schematic under **Shared on this server** (or under **Your placements**).
2. Scroll to the **Surroundings** panel.
3. Choose a new margin under **Blocks around it** and click **Recapture**, **Capture N blocks**, or **Remove surroundings**.

The snapshot only captures chunks the server currently has loaded, clamped to the dimension's floor and ceiling Y limits. It leaves out the schematic's own non-air positions because live build progress comes from the world there.

## Size limits and missing chunks

Surroundings reads run on the server thread and are capped at 4,194,304 blocks total (schematic plus margin on all sides). Any margin button whose total box exceeds that cap is disabled and shows the block count on hover. So a large schematic only gets the smaller margins.

The **Surroundings** panel reports how long ago the snapshot was taken and how many chunks were loaded (`X of Y chunks`). If some chunks were unloaded on the server during capture, those areas appear empty and the panel tells you how many chunks were missed. Walk near those chunks in Minecraft so the server loads them, then click **Recapture**.

## Display modes

Open the schematic under **Shared on this server** to view its surroundings (viewing your local copy under **Your placements** shows only the schematic). In the **Surroundings** panel, choose how terrain renders:

| Mode       | Effect                                                                    |
| ---------- | ------------------------------------------------------------------------- |
| Faded      | Mostly greyed out so the schematic stands out against the land (default). |
| Full color | Shows surrounding blocks in their normal colours.                         |
| Hidden     | Hides the surrounding snapshot completely.                                |

Surroundings hide while you isolate a single material or switch the build-progress filter to **Remaining** or **Problems**, and they do not affect camera framing when you press `F`.

Hovering a block from the surroundings shows its name, coordinates, and when the snapshot was captured. Clicking one clears material isolation.

## Interaction with other features

- In [Order mode](Viewer.md#survival-build-order-order-mode), solid blocks in the captured surroundings count as already-placed support you can build against.
- In the [Mob Spawning](Mob-Spawning.md) panel, spawnable-block checks cover both the schematic and its captured surroundings.
- Saved offline copies in [Multiple Servers](Multiple-Servers.md) store only the schematic blocks, not the surrounding terrain snapshot.
- If a server admin later revokes your `terrain-capture` permission, your existing snapshot stays as long as the schematic does not move. If you move the placement and try to click **Update copy**, click **Remove surroundings** first (removing requires no capture permission).
