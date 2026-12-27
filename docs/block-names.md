# Block names in Desktop

Desktop uses the same Java version as the active block table. Without a table, it uses the newest Java line bundled with Desktop. Opening a file saved by an older game does not switch the language source.

The viewer asks for names in its own language. Names saved by the mod include resource packs and mods and take priority. Desktop fills missing vanilla block names from verified local files, then tries English. Materials and hover cards show the full ID beside a fallback. The ID, its words, English and the displayed name all work as search terms.

## Getting the files

Use the official Minecraft Launcher to start the matching Java Edition version once, then reopen Desktop. On a computer without game files, Desktop can still open the schematic and show readable words from IDs. It never downloads a language file. A browser opening an ordinary schematic cannot read launcher folders.

Desktop checks standard Minecraft, Prism, MultiMC, PolyMC, ATLauncher, Modrinth App and CurseForge locations and game folders added in Desktop. A launcher can use a separate or relocated asset store. If Desktop cannot find a matching copy, opening a world with the Litescape mod saves the game's own names for later use.

The private Desktop search response carries the extra names. Export as web page still uses only the existing exportable map, filtered to IDs in the build. Local lookup data and search aliases stay on the device.

## Updating the checksums

The [Minecraft EULA](https://www.minecraft.net/en-us/eula) and [usage guidelines](https://www.minecraft.net/en-us/usage-guidelines) govern game files. Keep game data out of the repository and build artifacts.

1. Find each supported release in the [Java version manifest](https://piston-meta.mojang.com/mc/game/version_manifest_v2.json). Verify the version JSON against its listed SHA-1, then the asset index against the version JSON's `assetIndex.sha1`.
2. In the index, read the object hashes for `minecraft/lang/<code>.json` for the nine non-English codes from `MC_LOCALE`. These are the launcher's content addresses. Only share a set across releases after comparing every hash. Recheck when Mojang revises an index. Older or newer objects with different hashes do not qualify.
3. For each bundled Java line, check the local game client's SHA-1 against `downloads.client.sha1`. Record the SHA-256 of the uncompressed `assets/minecraft/lang/en_us.json` entry. Desktop can verify that single entry without loading the entire client. Patch releases used only by saved tables already have English in those tables.
4. Update [the pins](../desktop/language-hashes.js) and run `node --test desktop/game-names.test.mjs`. Test an empty profile and one with the verified files. Compare the block keys against the local language data, using the standing banner for wall banners. Keep actual translations out of fixtures and reports.
