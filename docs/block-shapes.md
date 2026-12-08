# Litescape's own block shapes

The mod records every block's shape from the running game. The code in `src/client/resources/web/shapes/` works shapes out from a block's id and state instead, so a build can be drawn where there is no game and no game file.

## Using them

```js
import { tableFor } from './shapes/index.js';
const table = tableFor([{ id: 'minecraft:oak_stairs', properties: { facing: 'east' } }]);
```

`tableFor` takes the states of a schematic's palette (`id` and `properties`, or `Name` and `Properties`) and returns a block table in the mod's format, with `states`, `defaults`, `tex` and `frames`. It leaves out blocks it has no shape for. The table has only the states asked for, so a list of what a block could be changed to needs `tableFor(allStates(['oak_stairs']))`. Nothing is prebuilt: a schematic's table takes a few milliseconds, and the code is far smaller than the table for all 36,000 states. The modules use nothing from the browser, so a worker or Node can import them too.

### The table

`states` maps a state's key, such as `minecraft:oak_slab[type=top,waterlogged=false]`, to what the viewer draws:

| Field                                             | Meaning                                                                                                                                                           |
| ------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `n`, `p`, `i`, `be`                               | The block, its properties, the item that places it and the kind of data it holds (`i` and `be` only where they apply)                                             |
| `air`                                             | Nothing to draw. The fields below are left out                                                                                                                    |
| `opaque`, `selfCull`                              | Hides its neighbors' faces against it, or only those of the same block                                                                                            |
| `light`, `spawnOn`, `spawnIn`, `open`, `collides` | Its light level, and what mobs and players can do on and in it                                                                                                    |
| `q`                                               | Its faces: `[texture, cull, tint, layer, shade, ...]`, then x, y, z, u, v for four corners, counterclockwise from outside, with a block and a texture both 0 to 1 |
| `f`                                               | The fluid in it: its kind, texture, color, layer and height                                                                                                       |
| `parts`                                           | For banners and decorated pots, the faces patterns and sherds go on, as [first, how many] in `q`                                                                  |
| `sign`                                            | Where a sign's text goes: four corners of the front and of the back, 24 numbers, then a line's width and height in the text's own units                           |

In a face, `texture` is an index into `tex`. `cull` and `shade` are sides: down, up, north, south, west, east are 0 to 5, and a `cull` of -1 is never hidden. `tint` is a color, or -1. `layer` is 0 for solid, 1 for a texture with holes, 2 for see-through. `defaults` has each block's default properties, and `tex` the textures' ids and their sizes in the game; a resource pack's pictures can be larger.

`frames` has the item frames, which are entities: `minecraft:item_frame`, `minecraft:glow_item_frame`, and each with `_map` added for one that holds a map. Each is a list of faces like `q`, but with the texture's id instead of its index. They look north, with their back on the block's south side.

One table covers every supported Minecraft version. Minecraft 26.3 has every block and state of the older versions except `chain` (now `iron_chain`) and the creaking heart's old properties, and both still get a shape. Texture names are 26.3's.

## Adding a block

Each file of blocks ends with a list of their kinds: the names, the states, how it's drawn, and what else the viewer needs to know. A new block that fits a kind is one more name there. A new block that doesn't fit needs a function that returns its boxes. In the states, a property's first value is its default:

```js
[woods('%_fence_gate'), 'facing=north|south|west|east in_wall open powered', fenceGate],
```

A new Minecraft version's blocks and states come from its data report (`java -DbundlerMainClass=net.minecraft.data.Main -jar server.jar --reports`). Use it only as a list of ids and properties, and don't commit it.

## How they were made

The shapes must not be a copy of the game's. When you add or change one:

- Write it from how the block looks and behaves in the game, or from public descriptions of it, such as the Minecraft Wiki's.
- Don't open the game's block models, blockstate files or code, or another project's copy of them, and don't run a tool that converts them.
- Add a line below if a family was made in another way than the ones there.

All of it so far was written by Claude, an AI model, from what it knows about the game. No model or blockstate file was opened.

| Files                                  | Made from                                                                                                                                                                                                                                                                                                                                                                                                                                                              |
| -------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `quads.js`, `index.js`, `palette.js`   | Litescape's own table format and colors, and the game's dye colors                                                                                                                                                                                                                                                                                                                                                                                                     |
| `facts.js`                             | Facts about the game: light levels, which item places a block, where mobs spawn                                                                                                                                                                                                                                                                                                                                                                                        |
| The lists of blocks and states         | The game's data report, and the names of textures                                                                                                                                                                                                                                                                                                                                                                                                                      |
| `building.js`                          | General knowledge of the blocks. For the bamboo fence and gate, also a look at the block in the game and at its texture, to see which part of the texture goes on which face                                                                                                                                                                                                                                                                                           |
| `redstone.js`, `plants.js`, `decor.js` | General knowledge of the blocks. For the shelf, shelf mushroom, sniffer egg, dried ghast, pitcher plant, propagule, cocoa, small dripleaf and potted azalea, also a look at the block in the game and at its texture                                                                                                                                                                                                                                                   |
| `special.js`                           | General knowledge of the blocks. The sizes of the parts of chests, banners, heads, bells, shulker boxes and pots, and the places of their faces in the texture, have to be the game's for its textures to fit. Where the parts sit on each other is from knowing the game too. How these blocks stand and where a sign's text goes follow the mod's own code (`Special.java`), which poses them as the game does. For signs and straw beds, also a look at the texture |
| Item frames, in `decor.js`             | General knowledge of item frames: their size, the planks around a leather back, and that the back is set in. How they hang and where the item goes follow the viewer's own code (`entities.js`). They were written without seeing the recorded frames or comparing with them                                                                                                                                                                                           |

The result was then compared with the shapes the mod records on a developer's computer, and corrected where it differed. `web-dev/shapes-check.mjs` does that: it prints how much of each block agrees, never the game's numbers. While the shapes were being written, a variant of it also said how much of each side agreed and whether a texture had to be turned or mirrored to match. None of the recorded data is in this repo.

## Colors

Grass, leaves and water have gray textures that the game colors by biome. Litescape uses one set of colors for everywhere, in `palette.js`: a mild green for grass, a green for each kind of leaf, and a clear blue for water. Redstone dust and stems have colors of their own there too. Banners have the game's dye colors, so that they match the patterns on them.

## Checking them

`node --test web-dev/shapes.test.mjs` checks that the viewer can draw every state. With the game's table on your computer (play once with the mod), `node web-dev/shapes-check.mjs 26.3` compares the two.

## Known differences

- Blocks the game turns or varies at random (stone, sand, lily pads, sea pickles, turtle eggs, chorus plants, fire) always look the same.
- Doors, trapdoors, fences, glass panes, bars, chiseled bookshelves, mushroom blocks and logs lying on their side show another part of their texture on some faces, mostly the narrow ones. So do many small blocks, such as chains, stems, bamboo, campfires, shelves, anvils, levers, rails, buttons and hoppers. On fence gates it's most faces, though the texture is plain planks.
- Walls and bars differ a little where their pieces meet: some hidden faces are drawn, and a few small ones are missing.
- Banners, beds, hanging signs and the bell differ a little, mostly in which part of the texture a narrow face shows. Each half of a double chest has a side where the two meet, which can't be seen.
- Copper golem statues are a plain copper figure, and the end portal and gateway are plain dark stone.
- Small dripleaf, propagules and tripwire hooks are the least like the game's: about the right size and in the right place, but not the same pieces.
- Coral wall fans, attached stems, potted azaleas, pitcher crops, petals, comparators and calibrated sculk sensors differ a little.
- Shelves look the same when they're powered or joined to another shelf. Dried ghasts have no tentacles, and a lit redstone torch has no glow around it.
