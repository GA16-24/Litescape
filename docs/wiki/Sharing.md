# Sharing

When both your client and the server run Litescape, you can share your schematic placements so other players can view them in 3D, check live build progress, read your notes, and load them into Litematica. You choose which placements to share.

## Sharing a placement

1. Load and place a schematic in Litematica or BuildPrint.
2. Open it under **Your placements** in the Litescape viewer (or click the **Share** button directly on its sidebar row).
3. Optional: if you are using Litematica and want the build at different coordinates, edit the **X**, **Y**, and **Z** fields under **Position** in the Overview panel. Sharing moves the placement in Litematica to those coordinates first (as long as the placement is not locked in Litematica).
4. Optional: if the server lets you capture [Surroundings](Surroundings.md), pick a margin (`None`, `8`, `16`, `32`, or `64` up to the server's limit).
5. Click **Share to server**.

Every new share starts set to **Only you** (`private`). Nobody else sees it until you change its access setting.

By default, each player can share up to 20 schematics at once (configurable via `max-shared-per-player` in `config/litweb-server.properties`), and a single upload can be at most 32 MiB.

### Updating or unsharing

If you move, rotate, mirror, or edit a placement after sharing it, open it under **Your placements** and click **Update copy**. Updating keeps your access list, player accept/deny answers, designer notes, contributor counts, and connected parts intact, and recaptures surroundings at the new location if you had surroundings enabled.

To remove a share from the server, click **Stop sharing**. Only the owner or a server operator (permission level 2+) can unshare a schematic.

### Merging overlapping shares

If you share a placement that overlaps another one of your own shares in the same dimension (or whose combined box reaches another of your shares), Litescape asks you to confirm before merging them into a single shared schematic.

- You cannot split merged shares back apart.
- Where two merged shares disagree on a block, the newly uploaded placement wins.
- Access settings, notes, and share-request answers carry over from the existing share.
- Contributors from all merged shares combine without double-counting blocks placed in the overlap.
- Connected parts pointing to any folded share automatically redirect to the merged share.
- Folded shares free up their slots toward the per-player share limit.
- If the newly uploaded placement does not cover the entire merged bounding box, the stored `.litematic` placement file is dropped so other players do not accidentally load only a partial copy in Litematica.

## Access control

Open a shared schematic you own (or manage as an operator) and scroll to the **Access** panel. Changes apply immediately and are enforced by the server: players without access cannot see or fetch the schematic.

| Setting                 | Who can see it                                                   |
| ----------------------- | ---------------------------------------------------------------- |
| Everyone on this server | Every player with Litescape receives a share request.            |
| Only people you choose  | Only you, the players you add (up to 100), and server operators. |
| Only you                | Hidden from everyone except you and server operators.            |

When **Only people you choose** is selected, type in the **Add a player by name** box. You can pick anyone currently online on the server or anyone who has previously contributed blocks to that schematic. Click the `×` button beside a player to remove their access.

Server operators can always view and manage all shared schematics on the server.

Removing a player's access stops their live updates, and Litescape deletes their saved offline copy the next time they join the server. It can't take back a file they already downloaded while they had access.

## Share requests and hiding

When another player shares a schematic you have access to, it waits for your answer before it joins your list:

- A notification toast appears with a **Review** button.
- A dot appears on the sidebar toggle if your sidebar is closed.
- The schematic shows up under **Share requests** at the top of the sidebar.

Click it to inspect the build, then click **Accept** to add it to **Shared on this server** or **Deny** to hide it. The server saves your choice per player and does not tell anyone else who denied a share.

You can hide an accepted schematic later by clicking **Hide** on its sidebar row. To bring back denied or hidden schematics, click the `N hidden` toggle next to the **Shared on this server** heading and click **Unhide**.

On older servers that do not support server-side share requests, hidden views are stored in your browser instead and can be restored all at once in **Settings** under **Hidden views**.

## Designer notes

The **Notes** panel lets the owner or an operator attach up to 4,000 characters of plain text to a shared schematic, such as farm rates, build order tips, or activation instructions. Type in the box and click **Save notes**. Everyone who can see the schematic can read the notes.

## Loading a shared schematic in Litematica

If you have Litematica installed and another player shared a placement from Litematica, an action button appears in the Overview panel: **Load in Litematica**.

Clicking **Load in Litematica**:

1. Downloads the schematic and placement data from the server, including container contents (chests, hoppers, barrels, and other block entities).
2. Saves the `.litematic` file into `<your schematics folder>/litescape/<shared-id>.litematic` so it survives game restarts.
3. Adds the placement directly into Litematica at its exact shared coordinates, rotation, and mirror.

While loaded, the schematic stays listed under **Shared on this server** instead of duplicating under **Your placements**. To remove the placement from your game, click **Remove from Litematica** (the saved `.litematic` file stays in `schematics/litescape/`). If the owner clicks **Update copy**, click **Load in Litematica** again to replace your copy with the new version.

BuildPrint placements can't be saved as `.litematic` files, so schematics shared from BuildPrint have no **Load in Litematica** button and no container contents.

## Contributors

The **Contributors** panel tracks who placed matching blocks for a shared schematic, starting from the moment it was shared. Each row shows the player's Minecraft face, block count, percentage of contributed blocks, and when they were last active.

How contributor counting works:

- A block counts when a player places it by hand with a block item and its block type matches the schematic at that coordinate.
- Placing the right block with the wrong orientation still counts.
- Each coordinate in the schematic is only credited once, so breaking and re-placing the same block does not inflate counts.
- Non-hand changes such as water/lava buckets, pistons pushing blocks, dispensers, or `/fill` do not count.
- Counts are saved and pushed to connected viewers at most every 5 seconds.
