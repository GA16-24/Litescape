# Shader Packs

Litescape can render your 3D view with Iris and OptiFine shader packs, right in the browser using WebGL 2. The mod reads the pack the way Iris does and translates it so the viewer can run its shadow, terrain, water, deferred, composite, and final passes.

## Enabling shaders

- Open the **Shaders** tab in the right details panel, or press `V` (or click the sparkle button in the top bar) to toggle shaders on and off.
- If you press `V` before picking a pack, Litescape opens the **Shaders** tab so you can choose one.

Your browser must support WebGL 2 with floating-point render targets (`EXT_color_buffer_float`).

## Installing and selecting packs

Litescape reads packs from the same `shaderpacks/` folder as Iris in your Minecraft instance. Both `.zip` archives and unpacked folders containing a `shaders/` directory are supported (up to 64 MB per pack). Click **Open folder** under **Your packs** to open that directory directly.

If you do not have any shader packs installed yet, the **Popular packs** section offers one-click downloads from Modrinth (once you have at least one pack, this list collapses into **Get more packs**):

- Complementary Reimagined
- BSL Shaders
- Complementary Unbound
- MakeUp Ultra Fast
- Sildur's Vibrant Shaders
- Solas Shader
- Super Duper Vanilla

Clicking **Get** downloads the pack's newest Iris version for your Minecraft version from Modrinth into your `shaderpacks/` folder, so Iris in game can use it too. If no version lists your Minecraft version, it takes the newest Iris version.

The packs tested so far are listed in the README's [Shader packs](../../README.md#shader-packs) section.

## Scene controls

When a pack is selected, the **Scene** section lets you adjust lighting and performance without recompiling the pack:

| Setting     | Default          | Options                                                                                                                                        |
| ----------- | ---------------- | ---------------------------------------------------------------------------------------------------------------------------------------------- |
| Time of day | `2500` (Morning) | Slider from `0` to `23900` in steps of `100`. Command palette also has Sunrise (`0`), Noon (`6000`), Sunset (`12000`), and Midnight (`18000`). |
| Weather     | Clear            | Clear or Rain                                                                                                                                  |
| Resolution  | `100%`           | `50%`, `75%`, or `100%`. On high-DPI screens, 100% means at most 1.5 pixels per screen point.                                                  |

Lowering Resolution to `75%` or `50%` improves frame rates with heavy packs on high-DPI displays.

## Pack settings and profiles

Litescape reads the pack's own `shaders.properties`, profiles, sub-screens, sliders, and `.lang` files (using your viewer language when the pack includes a matching translation).

- If an Iris config file (`shaderpacks/<pack>.txt`) exists for that pack, Litescape starts from those values so the browser view matches your in-game settings.
- Changes you make in Litescape are saved to `config/litweb-shaders.json` and do not overwrite your Iris `.txt` file.
- Use **Profile** to switch presets (or select profiles from the command palette).
- Use the **Search N settings** box to filter across all screens by option name, the pack's internal option name, or description.
- Modified options show an individual reset button; click **Reset N** in the header to restore every option to the pack's defaults.
- Options that a pack switches off on macOS appear locked as `Not available in the browser`, because the browser has similar limits. Complementary's Colored Lighting and World Space Reflections are examples.

## Browser limitations

WebGL 2 has tighter limits than desktop OpenGL, so some shader features are not supported. If part of a pack fails to compile for WebGL 2, Litescape still runs the rest of the pack and lists the skipped programs under **Unavailable in the browser**.

- No compute shaders or geometry shaders.
- Terrain and water only: no entities, clouds, particles, or hand passes.
- Biome uniforms always report Plains.
- LabPBR normal and specular texture maps are not loaded yet.
- [Mob Spawning](Mob-Spawning.md) marks and [Farm Test](Farm-Test.md) marks do not render while shaders are enabled.
- Shader packs are only available when connected to Minecraft, not inside the desktop app's standalone [Farm Test](Farm-Test.md) window.
