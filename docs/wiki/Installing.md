# Installing

You can install Litescape with the desktop app or by placing the mod jar in your `mods/` folder yourself. Both methods install the same Fabric mod.

## Install with the desktop app

The desktop app detects your existing Minecraft instances, installs the matching Litescape jar and its dependencies, and updates the mod automatically when you update the app.

### Download the app

On macOS and Linux with Homebrew:

```sh
brew install --cask GA16-24/tap/litescape
```

On Windows, download and run the `.exe` installer from the [releases page](https://github.com/GA16-24/homebrew-tap/releases) (`win-arm64` on ARM devices). On Linux without Homebrew, download the `.AppImage`, `.deb`, or `.rpm` from the same page.

The macOS build is not notarized yet. Installing through Homebrew clears the quarantine flag for you. If you download the `.dmg` directly, open System Settings, go to Privacy & Security, and allow the app to run.

### Install into an existing instance

Open the Litescape app. While Minecraft is closed, the waiting screen lists every instance it finds from:

- Minecraft Launcher (including the Microsoft Store version on Windows)
- Prism Launcher (including Flatpak on Linux)
- Modrinth App
- CurseForge

Click **Install** next to any Fabric instance on Minecraft 1.21.1 to 26.3. The app downloads Fabric API, MaLiLib, and Litematica from Modrinth if any of them are missing, then copies the Litescape jar built for that Minecraft version into `mods/`.

If your launcher is not on that list, click **Add instance folder…** and choose the instance directory. For a plain folder with no launcher metadata, the app reads the Minecraft version from an existing Fabric API jar inside `mods/`, so install Fabric API there first if the app cannot tell the version.

Close Minecraft before clicking **Install** or **Remove** on Windows, because Windows locks loaded `.jar` files while the game is open.

### Create a ready-to-play instance

If you do not have a Fabric instance yet, click **Create Litescape instance** on the waiting screen. This adds a `Litescape` profile to the official Minecraft Launcher with its own game folder (`litescape/` inside the launcher's `.minecraft` folder, or `minecraft` on macOS) containing Fabric Loader, Fabric API, MaLiLib, Litematica, and Litescape for the newest supported Minecraft version (26.3).

Close the Minecraft Launcher before clicking **Create Litescape instance**. If the launcher is open, it may overwrite `launcher_profiles.json` when it closes and erase the new profile.

## Manual installation

Download the jar for your Minecraft version from [Modrinth](https://modrinth.com/mod/litescape) and put it in your `mods/` folder. The same jar works on both the client and the server.

### Requirements

| Side              | Required mods and versions                                                                   |
| ----------------- | -------------------------------------------------------------------------------------------- |
| Client            | Fabric Loader 0.20.1+, Fabric API, Litematica (with MaLiLib) or BuildPrint 0.1.46, Litescape |
| Server (optional) | Fabric Loader 0.20.1+, Fabric API, Litescape (no Litematica or MaLiLib needed)               |

Java 21 or newer is required for Minecraft 1.21.1 to 1.21.11. Java 25 is required for Minecraft 26.1 to 26.3.

If you run the client without Litematica or BuildPrint installed, Litescape disables its web viewer on startup.

### Choosing the right jar

There is one jar for each Litematica release line. Check the suffix at the end of the filename and match it to your Minecraft version:

| Jar suffix | Minecraft versions     |
| ---------- | ---------------------- |
| `+1.21.1`  | 1.21.1                 |
| `+1.21.2`  | 1.21.2, 1.21.3         |
| `+1.21.4`  | 1.21.4                 |
| `+1.21.5`  | 1.21.5                 |
| `+1.21.6`  | 1.21.6, 1.21.7, 1.21.8 |
| `+1.21.9`  | 1.21.9, 1.21.10        |
| `+1.21.11` | 1.21.11                |
| `+26.1`    | 26.1, 26.1.1, 26.1.2   |
| `+26.2`    | 26.2                   |
| `+26.3`    | 26.3                   |

Jars for Minecraft 1.21.1 through 26.1 are larger because they bundle LWJGL's `shaderc` and `SPIRV-Cross` native libraries for the [Shader Packs](Shader-Packs.md) tab. Minecraft 26.2 and 26.3 ship those libraries themselves, so those jars are smaller.

## Server installation

Installing Litescape on your Fabric server is optional. Without the server mod, the client viewer still works for your own area selection (reading whichever chunks your client has loaded) and your own local placements.

Adding the Litescape jar and Fabric API to a Fabric server enables:

- Sharing placements with other players, access control, and share requests
- Live build progress and contributor tracking on shared schematics
- Capturing surrounding terrain around shared builds
- Checking Nether and End portal links across connected farm parts
- Reading area selections from the chunks the server has loaded, not only your client's (for players allowed by `region-read`)

Litematica and MaLiLib are client-only mods, so the server does not need them. See [Server Settings and Commands](Server-Settings-and-Commands.md) for configuring `config/litweb-server.properties`.
