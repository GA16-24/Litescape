# Server Settings and Commands

## Server configuration

When a Fabric server starts with Litescape installed, it creates `config/litweb-server.properties` if the file does not exist. Edit the file and restart the server to apply changes. For the three permission keys, any value other than `ops` or `everyone` works like `none`.

| Key                     | Allowed values            | Default    | Description                                                                                                                                                                                |
| ----------------------- | ------------------------- | ---------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `region-read`           | `ops`, `everyone`, `none` | `ops`      | Who can read world areas from the server for the Selection view and check unloaded portals in the full portal index. Players without permission fall back to their client's loaded chunks. |
| `shared-progress`       | `ops`, `everyone`, `none` | `everyone` | Who can poll live build progress and run portal checks on shared schematics. Set to `ops` on competitive servers if you want to prevent players from scouting build activity.              |
| `max-shared-per-player` | Integer                   | `20`       | Maximum number of schematics one player can share at the same time.                                                                                                                        |
| `terrain-capture`       | `ops`, `everyone`, `none` | `ops`      | Who can capture surrounding terrain snapshots around shared schematics. Keep as `ops` if you do not want players revealing underground ores or nearby bases.                               |
| `terrain-max-margin`    | `0` to `64`               | `32`       | Maximum radius in blocks around a shared schematic that surroundings capture may cover. Values above `64` are clamped to `64`.                                                             |

Operator permission (`ops`) means permission level 2 or higher. Operators can also view and manage every shared schematic on the server, regardless of its access setting.

Server-side world reads only touch chunks that are already loaded. A far-away area selection never loads or generates chunks on the server.

### Where server data lives

Shared schematics and metadata are stored inside your world folder at `<world>/litweb/`:

| File               | Contents                                                                                                             |
| ------------------ | -------------------------------------------------------------------------------------------------------------------- |
| `index.json`       | Metadata for all shared schematics (names, owners, access lists, share-request answers, notes, links, contributors). |
| `<id>.bin`         | Compressed block volume for a shared schematic.                                                                      |
| `<id>.litematic`   | The Litematica placement with its schematic and container contents, when shared from Litematica.                     |
| `<id>.terrain.bin` | Captured surroundings snapshot, if enabled.                                                                          |
| `<id>.credited`    | Which blocks have already been credited to contributors, so re-placing a block does not count twice.                 |

## Commands

### Client command

| Command   | Where it works                        | Description                                                                                                                                                                                           |
| --------- | ------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `/litweb` | Client (singleplayer and multiplayer) | Opens the Litescape desktop app if it has been used on this computer (falling back to the browser after 10 seconds if the app does not respond), or opens `http://127.0.0.1:<port>/` in your browser. |

### Test Server commands

These commands only exist on the desktop app's own Test Server, which runs them for you during a farm test. They need permission level 4 and are not available on regular multiplayer servers.

| Command             | Description                                                        |
| ------------------- | ------------------------------------------------------------------ |
| `/litweb-farm run`  | Runs the farm test job defined in `litweb-farm/job.json`.          |
| `/litweb-farm stop` | Stops the currently running farm test and keeps its counts so far. |

## Privacy and security

- The client's local web server only listens on this computer (`127.0.0.1`), on the first free port from `8723` to `8732`, and refuses requests made by other websites.
- Saved server lists and cached schematic copies live in `~/.litescape/<player UUID>/`, separated per Minecraft account.
- Client shader settings are stored in `config/litweb-shaders.json`.
- Network requests outside your Minecraft server only happen when you open the Shaders tab (fetching icons and download counts from Modrinth, or downloading a featured pack you click **Get** on), when loading contributor faces from Mojang (`textures.minecraft.net`), or when the desktop app installs dependencies or server jars from Modrinth and Fabric Meta.

## Hard limits

| Limit                                    | Value                                              | Where it applies                                                                       |
| ---------------------------------------- | -------------------------------------------------- | -------------------------------------------------------------------------------------- |
| Maximum view volume                      | 16,777,216 blocks (256×256×256)                    | Any 3D view (selection, placement, shared, or Farm Test)                               |
| Maximum world read                       | 4,194,304 blocks                                   | Server/client area selection reads and surroundings captures (runs on the game thread) |
| Maximum share upload size                | 32 MiB                                             | Uploading a placement to a server                                                      |
| Maximum players in access list           | 100                                                | "Only people you choose" access mode                                                   |
| Maximum designer notes length            | 4,000 characters                                   | Notes panel on a shared schematic                                                      |
| Maximum connected parts                  | 8 per schematic                                    | Connected parts panel                                                                  |
| Maximum portals checked                  | 32 per request (4,096 portal blocks per schematic) | Portals panel                                                                          |
| Maximum shader pack size                 | 64 MiB                                             | Local or downloaded shader packs                                                       |
| Maximum unique block states in Farm Test | 32,768                                             | `.litematic` files opened in the Farm Test window                                      |
| Build progress poll interval             | 2 seconds (server rate-limit: 750 ms)              | Live placements and shared schematics                                                  |
| Portal check rate-limit                  | 2 seconds                                          | Portals panel                                                                          |
| Contributor save/broadcast interval      | Every 5 seconds (100 ticks)                        | Server contributor tracking                                                            |
