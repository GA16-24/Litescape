// What the viewer needs to know about a block besides its shape.

const on = (v) => v === 'true';

const LIGHT = [
  [
    /^(lava|fire|glowstone|jack_o_lantern|lava_cauldron|end_portal|beacon|sea_lantern|end_gateway|conduit|lantern|.*copper_lantern|shroomlight|.*froglight)$/,
    15,
  ],
  [/^(copper_)?(wall_)?torch$|^end_rod$/, 14],
  [/^copper_wall_torch$/, 14],
  [/^(soul_fire|soul_torch|soul_wall_torch|soul_lantern|crying_obsidian)$/, 10],
  [/^nether_portal$/, 11],
  [/^(enchanting_table|ender_chest)$/, 7],
  [/^sculk_catalyst$/, 6],
  [/^amethyst_cluster$/, 5],
  [/^large_amethyst_bud$/, 4],
  [/^magma_block$/, 3],
  [/^(medium_amethyst_bud|firefly_bush)$/, 2],
  [/^(brown_mushroom|brewing_stand|end_portal_frame|dragon_egg|small_amethyst_bud|(calibrated_)?sculk_sensor)$/, 1],
  [/^(furnace|smoker|blast_furnace)$/, (p) => (on(p.lit) ? 13 : 0)],
  [/redstone_ore$/, (p) => (on(p.lit) ? 9 : 0)],
  [/^redstone_(wall_)?torch$/, (p) => (on(p.lit) ? 7 : 0)],
  [/^(redstone_lamp|campfire)$/, (p) => (on(p.lit) ? 15 : 0)],
  [/^soul_campfire$/, (p) => (on(p.lit) ? 10 : 0)],
  [/candle$/, (p) => (on(p.lit) ? 3 * p.candles : 0)],
  [/candle_cake$/, (p) => (on(p.lit) ? 3 : 0)],
  [/oxidized_copper_bulb$/, (p) => (on(p.lit) ? 4 : 0)],
  [/weathered_copper_bulb$/, (p) => (on(p.lit) ? 8 : 0)],
  [/exposed_copper_bulb$/, (p) => (on(p.lit) ? 12 : 0)],
  [/copper_bulb$/, (p) => (on(p.lit) ? 15 : 0)],
  [/^cave_vines/, (p) => (on(p.berries) ? 14 : 0)],
  [/^glow_lichen$/, (p) => (['down', 'up', 'north', 'south', 'west', 'east'].some((f) => on(p[f])) ? 7 : 0)],
  [/^light$/, (p) => +p.level],
  [/^sea_pickle$/, (p) => (on(p.waterlogged) ? 3 + 3 * p.pickles : 0)],
  [/^respawn_anchor$/, (p) => [0, 3, 7, 11, 15][p.charges]],
  [/^trial_spawner$/, (p) => ({ inactive: 0, waiting_for_players: 4, cooldown: 0 })[p.trial_spawner_state] ?? 8],
  [/^vault$/, (p) => (p.vault_state === 'inactive' ? 6 : 12)],
];

/** How bright the block is, 0 to 15. */
export function light(id, p) {
  const level = LIGHT.find(([re]) => re.test(id))?.[1] ?? 0;
  return typeof level === 'function' ? level(p) : level;
}

const ITEMS = {
  redstone_wire: 'redstone',
  wheat: 'wheat_seeds',
  beetroots: 'beetroot_seeds',
  torchflower_crop: 'torchflower_seeds',
  pumpkin_stem: 'pumpkin_seeds',
  melon_stem: 'melon_seeds',
  cocoa: 'cocoa_beans',
  tripwire: 'string',
  carrots: 'carrot',
  potatoes: 'potato',
  pitcher_crop: 'pitcher_pod',
  sweet_berry_bush: 'sweet_berries',
  powder_snow: 'powder_snow_bucket',
  cave_vines: 'glow_berries',
  big_dripleaf_stem: 'big_dripleaf',
  water_cauldron: 'cauldron',
  lava_cauldron: 'cauldron',
  powder_snow_cauldron: 'cauldron',
};
const NO_ITEM =
  /^(water|lava|tall_seagrass|piston_head|moving_piston|(soul_)?fire|nether_portal|attached_.*|end_portal|end_gateway|potted_.*|frosted_ice|(kelp|weeping_vines|twisting_vines|cave_vines)_plant|bamboo_sapling|bubble_column|.*candle_cake)$/;

/** The item a block is placed from. */
export const item = (id) => (NO_ITEM.test(id) ? 'air' : (ITEMS[id] ?? id.replace(/(^|_)wall_(?!.*_wall$)/, '$1')));

const ENTITIES = [
  [/^suspicious_/, 'brushable_block'],
  [/^spawner$/, 'mob_spawner'],
  [/^(ender|trapped)_chest$/, (id) => id],
  [/chest$/, 'chest'],
  [/hanging_sign$/, 'hanging_sign'],
  [/_sign$/, 'sign'],
  [/_shelf$/, 'shelf'],
  [/command_block$/, 'command_block'],
  [/^(?!piston).*_(skull|head)$/, 'skull'],
  [/banner$/, 'banner'],
  [/shulker_box$/, 'shulker_box'],
  [/campfire$/, 'campfire'],
  [/^bee(_nest|hive)$/, 'beehive'],
  [/copper_golem_statue$/, 'copper_golem_statue'],
  [
    /^(dispenser|dropper|chiseled_bookshelf|creaking_heart|furnace|smoker|blast_furnace|jukebox|enchanting_table|brewing_stand|end_portal|end_gateway|beacon|comparator|daylight_detector|hopper|conduit|barrel|lectern|bell|structure_block|jigsaw|test_block|test_instance_block|potent_sulfur|(calibrated_)?sculk_(sensor|catalyst|shrieker)|decorated_pot|crafter|trial_spawner|vault)$/,
    (id) => id,
  ],
];

/** The kind of data a block carries (a chest's items, a sign's text), or undefined. */
export function blockEntity(id) {
  const kind = ENTITIES.find(([re]) => re.test(id))?.[1];
  return typeof kind === 'function' ? kind(id) : kind;
}

/** The fluid in a block: what it is and how high it stands, in eighths of the source's height; undefined for none. */
export function fluid(id, p) {
  if (id === 'water' || id === 'lava') return [id, p.level > 0 && p.level < 8 ? 8 - p.level : 8];
  if (on(p.waterlogged) || /^(tall_)?seagrass$|^kelp(_plant)?$|^bubble_column$/.test(id)) return ['water', 8];
  return undefined;
}

const NO_SPAWN =
  /glass$|_leaves$|trapdoor$|copper_grate$|^(bedrock|barrier|magma_block|scaffolding|ice|frosted_ice|cactus|honey_block)$/;
/** Blocks that count as having a whole, level top though it isn't drawn as one. */
export const level = (id) => /azalea$|shulker_box$/.test(id);
/** Whether mobs spawn on a block with a whole, level top. */
export const spawns = (id, p) =>
  /^(jack_o_lantern|redstone_lamp)$/.test(id) || (!NO_SPAWN.test(id) && light(id, p) < 14);

const SIGNAL =
  /^(redstone_wire|redstone_(wall_)?torch|lever|.*_button|.*_pressure_plate|tripwire_hook|.*rail|.*fire|sweet_berry_bush|wither_rose|powder_snow|cactus)$/;
/** Whether a block that can be walked through keeps mobs from spawning inside it. */
export const keepsClear = (id) => SIGNAL.test(id);

// Pictures that aren't 16 by 16.
const SIZES = [
  [/^block\/(.*_(hanging_)?sign|.*_shelf|shelf_mushroom_.*|dried_ghast_.*_tentacles)$/, 32, 32],
  [/^block\/straw_bed$/, 64, 64],
  [/^entity\/(bell\/bell_body|decorated_pot\/decorated_pot_base)$/, 32, 32],
  [/^entity\/conduit\/base$/, 32, 16],
  [/^entity\/decorated_pot\//, 16, 16],
  [/^entity\/(creeper\/creeper|skeleton\/(wither_)?skeleton)$/, 64, 32],
  [/^entity\/enderdragon\/dragon$/, 256, 256],
  [/^entity\//, 64, 64],
  [/^/, 16, 16],
];
export const size = (texture) => SIZES.find(([re]) => re.test(texture)).slice(1);

const SEE_THROUGH =
  /glass(_pane_top)?$|^(ice|frosted_ice_\d|slime_block|honey_block_.*|nether_portal|water_still|tripwire)$/;
/** How the viewer draws a texture: 0 solid, 1 with holes, 2 see-through. */
export const layer = (texture, opaque) => (SEE_THROUGH.test(texture) ? 2 : opaque ? 0 : 1);
