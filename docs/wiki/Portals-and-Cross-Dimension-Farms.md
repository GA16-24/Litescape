# Portals and Cross-Dimension Farms

Farms often span two dimensions, such as a gold farm on the Nether roof sending items or mobs to storage in the Overworld, or an Overworld farm sending entities through an End portal. On a server running Litescape, you can link those shared schematics together and check where every portal in them actually leads.

## Connecting parts of a farm

1. Share each part of the farm to the server (in its own dimension).
2. Open one of the shared schematics under **Shared on this server**.
3. In the **Connected parts** panel, pick another shared schematic from the dropdown and click **Connect**.

Rules for connected parts:

- Only the owner of both schematics (or a server operator) can connect or disconnect them.
- Each schematic can connect to up to 8 other parts.
- Connections are two-way: both schematics list each other.
- Players only see connected parts they have access to.
- Click a connected part to switch to it, or `⌘`-click / `Ctrl`-click (or middle-click) to open it in a second browser tab side by side.
- Click the `×` button beside a part to disconnect it.

## Checking portals

Whenever you open a live shared schematic that has connected parts or contains lit Nether or End portal blocks, the **Portals** panel appears automatically and queries the server. Click the refresh icon in the panel header to re-check after building or moving portals (rate-limited to once every 2 seconds).

The server evaluates up to 32 portals per request (scanning up to 4,096 portal blocks per schematic) using Minecraft's own portal rules:

- Nether portals scale entity coordinates by 8 between the Nether and Overworld and clamp to the world border. Litescape tests near all four corners of every lit portal block, because scaling a single Nether block by 8 spreads its corners across 8 blocks in the Overworld.
- For each corner, it searches a square of radius 16 blocks in the Nether or 128 blocks in the Overworld, picking the nearest candidate portal by distance (with lowest Y breaking ties). Candidates include both existing built portals in the world and planned portals in your connected schematics.
- End portals leading into the End go to the obsidian platform (`100, 50, 0`). End portals leaving the End go to the world spawn, on top of the highest block there.

## Reading portal results

Problems are sorted to the top of the **Portals** panel, with a warning badge showing how many portals need fixing. Each row displays `Source part → Destination`, any issue note, and the coordinates `from X, Y, Z → Dimension X, Y, Z` (World spawn rows show only the dimension).

| Status                            | Icon        | Meaning                                                                                                                                                                                                                   |
| --------------------------------- | ----------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Lands in a connected part         | Green check | Every block in the portal links to the expected portal in a connected part. Shows `Not built yet` (or `Not built or not loaded`) if it matches a planned portal that is not in the world yet.                             |
| End platform / World spawn        | Green check | An End portal leading to the End obsidian platform or back to world spawn.                                                                                                                                                |
| Other portal (`Not in this farm`) | Warning     | Entities will link to an unrelated portal outside your connected farm parts.                                                                                                                                              |
| New portal                        | Warning     | No portal was found within the search radius (16 blocks in the Nether, 128 in the Overworld), so Minecraft will generate a new portal. If that spot falls inside a connected part, it warns `Can break blocks in <part>`. |
| `X of Y blocks go elsewhere`      | Warning     | A wide or misaligned portal splits across multiple destinations depending on where in the portal an entity enters.                                                                                                        |

When a portal lands inside one of your connected parts, clicking its row opens that part and moves the camera straight to the exit coordinates (switching layer mode to **All** if the layer slider had hidden that Y level). `⌘`-click or middle-click opens the exit in a new tab.

## Permissions and unloaded chunks

Portal checking requires `shared-progress` permission on the server.

Checking existing portals across unloaded chunks reads the server's on-disk portal index, which could otherwise reveal other players' portal locations. Because of that, Litescape only checks the full portal index for players who have `region-read` permission (operators by default) or when you are alone in a singleplayer world. For other players, only portals in currently loaded chunks are checked, and the panel displays a note: `Only loaded chunks were checked. Operators can check the rest.`
