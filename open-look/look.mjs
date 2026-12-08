// The open look: every texture by name, drawn when asked for.
import banners from './banners.mjs';
import dyed from './dyed.mjs';
import ground from './ground.mjs';
import items from './items.mjs';
import letters from './letters.mjs';
import metal from './metal.mjs';
import oddities from './oddities.mjs';
import { dice, png } from './paint.mjs';
import paintings from './paintings.mjs';
import plants from './plants.mjs';
import redstone from './redstone.mjs';
import rock from './rock.mjs';
import sheets from './sheets.mjs';
import wood from './wood.mjs';
import workshop from './workshop.mjs';

const painters = new Map();
/** Adds one texture: paint(roll) gives its Tile. The roll is the same every time, so a texture never changes by itself. */
const add = (name, paint) => {
  if (painters.has(name)) throw new Error(`${name} is painted twice`);
  painters.set(name, paint);
};
/** A texture's Tile, freshly painted. */
const tile = (name) => painters.get(name)(dice(name));
for (const part of [
  wood,
  rock,
  ground,
  dyed,
  metal,
  plants,
  workshop,
  redstone,
  oddities,
  items,
  sheets,
  banners,
  paintings,
  letters,
])
  part(add, tile);

/** How many frames the game's animated blocks have. Recorded looks place their parts on the whole strip. */
const FRAMES = {
  2: 'blast_furnace_front_on',
  3: 'copper_lantern exposed_copper_lantern lantern magma oxidized_copper_lantern smoker_front_on soul_lantern stonecutter_saw weathered_copper_lantern',
  4: 'campfire_log_lit chain_command_block_back chain_command_block_conditional chain_command_block_front chain_command_block_side command_block_back command_block_conditional command_block_front command_block_side prismarine repeating_command_block_back repeating_command_block_conditional repeating_command_block_front repeating_command_block_side sculk sculk_vein soul_campfire_log_lit',
  5: 'crimson_stem sea_lantern warped_stem',
  8: 'campfire_fire sculk_catalyst_side_bloom sculk_catalyst_top_bloom soul_campfire_fire',
  10: 'firefly_bush_emissive sculk_shrieker_can_summon_inner_top sculk_shrieker_inner_top',
  16: 'lava_flow sculk_sensor_tendril_active sculk_sensor_tendril_inactive',
  18: 'seagrass',
  19: 'tall_seagrass_bottom tall_seagrass_top',
  20: 'kelp kelp_plant lava_still',
  32: 'fire_0 fire_1 nether_portal respawn_anchor_top soul_fire_0 soul_fire_1 water_flow water_still',
};
const frames = new Map(
  Object.entries(FRAMES).flatMap(([n, blocks]) => blocks.split(' ').map((b) => [`block/${b}`, Number(n)])),
);

export const names = [...painters.keys()];
/** A texture's size and RGBA bytes. The frames of an animated one are all the same; frame is the height of one. */
export function draw(name) {
  const t = tile(name);
  const n = frames.get(name) ?? 1;
  const one = t.rgba();
  const rgba = new Uint8Array(one.length * n);
  for (let k = 0; k < n; k++) rgba.set(one, k * one.length);
  return { w: t.w, h: t.h * n, frame: t.h, rgba };
}
export function drawPng(name) {
  const { w, h, rgba } = draw(name);
  return png(rgba, w, h);
}
