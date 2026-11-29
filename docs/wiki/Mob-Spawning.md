# Mob Spawning

The **Mob spawning** panel marks every floor block in the current 3D view where the dimension's main farm mob could spawn. Use it to find the spots you missed while spawnproofing a farm or perimeter.

## Turning it on

1. Open any view (an area selection, a local placement, a shared schematic, or a file in Farm Test).
2. Scroll to **Mob spawning** in the Details tab and turn on **Mark blocks mobs can spawn on**.

Every spawnable floor block gets a translucent magenta square drawn just above its top face, and the panel header shows the count of spawnable blocks found in the whole view.

## Rules by dimension

Litescape uses the game's own spawn rules for the view's dimension (whether a mob can stand on the block, whether the air space above it is clear, and the block-light limit):

| Dimension                         | Mob checked      | Headroom needed | Block light rule                                   | How to spawnproof                                                  |
| --------------------------------- | ---------------- | --------------- | -------------------------------------------------- | ------------------------------------------------------------------ |
| Overworld (and custom dimensions) | Zombie           | 2 blocks        | Block light 0 (or dimension's monster light limit) | Light them, cover them (slabs, buttons, carpets), or dig them out. |
| The Nether                        | Zombified Piglin | 2 blocks        | Any light (up to 15; torches do not stop them)     | Cover them or dig them out.                                        |
| The End                           | Enderman         | 3 blocks        | Block light 0 (or dimension's monster light limit) | Light them, cover them, or dig them out.                           |

A few details match vanilla Minecraft behavior:

- Zombified piglins cannot spawn on Nether Wart Blocks, so those are not marked.
- Zombified piglins can spawn on Magma Blocks because they are immune to fire, so exposed Magma Blocks are marked.
- Endermen check the bottom two cells for spawn-blocking blocks and the third cell above for collision and fluids.

## Limits to keep in mind

- Litescape calculates block light by flood-filling from light-emitting blocks inside the view. Light coming from torches or lanterns placed outside the view box is not seen, so blocks near the edges may show as spawnable even if a torch sits just outside the box.
- The check only covers blocks inside the view. For a mob farm, you still need everything within 128 blocks of your AFK spot spawnproofed. To check land around a shared build, share it with [Surroundings](Surroundings.md) enabled.
- Mob spawning marks do not display while a [Shader Pack](Shader-Packs.md) is turned on. Turn shaders off with `V` to see the magenta squares.
