// The names blocks are made from, the textures they share and Litescape's own colors for what the game colors by biome.

export const COLORS =
  'white orange magenta light_blue yellow lime pink gray light_gray cyan purple blue brown green red black'.split(' ');
export const WOODS =
  'oak spruce birch jungle acacia cherry dark_oak pale_oak mangrove poplar bamboo crimson warped'.split(' ');
export const STEMS = { crimson: 'stem', warped: 'stem' };
const AGES = ['', 'exposed_', 'weathered_', 'oxidized_'];

/** "%_wool" for every color: white_wool, orange_wool, … */
const fill = (list) => (pattern) => pattern.split(' ').flatMap((p) => list.map((w) => p.replace('%', w)));
export const colors = fill(COLORS);
export const woods = fill(WOODS);
/** "%copper_grate" for every age of copper, waxed or not. */
export const copper = fill(['', 'waxed_'].flatMap((w) => AGES.map((a) => w + a)));

/** Waxed copper and infested stone look like the block they're made from. */
export const plain = (id) => id.replace(/^(waxed|infested)_/, '');

/** A property's value, "true" or "false" in a block's state. */
export const on = (v) => v === 'true';
export const SIDES = ['north', 'east', 'south', 'west'];

// Properties many blocks have, with the default first.
export const FACING = 'facing=north|south|west|east';
export const FACING6 = 'facing=north|east|south|west|up|down';

// What the viewer needs to know about a block (index.js).
export const full = { opaque: true };
export const clear = { selfCull: true };
export const through = { through: true };

/** A cube's faces: a front, sides and ends. */
export const front = (f, side, end = side) => ({ n: f, side, end });
/** "x_side" around, "x_top" above and "x_top" or `d` below. */
export const sided = (id, d = `${id}_top`) => ({ side: `${id}_side`, u: `${id}_top`, d });

// Grass, leaves and water have gray textures that the game colors by biome. These are one mild green summer for everywhere.
export const GRASS = 0x86b953;
export const WATER = 0x3f78dc;
export const LEAVES = {
  oak: 0x6cb53c,
  jungle: 0x55a92f,
  acacia: 0x7aa63a,
  dark_oak: 0x55922f,
  mangrove: 0x86ad43,
  spruce: 0x5c9163,
  birch: 0x84a556,
};

const MATERIALS = {
  petrified_oak: 'oak_planks',
  quartz: { side: 'quartz_block_side', end: 'quartz_block_top' },
  smooth_quartz: 'quartz_block_bottom',
  sandstone: { side: 'sandstone', u: 'sandstone_top', d: 'sandstone_bottom' },
  red_sandstone: { side: 'red_sandstone', u: 'red_sandstone_top', d: 'red_sandstone_bottom' },
  cut_sandstone: { side: 'cut_sandstone', end: 'sandstone_top' },
  cut_red_sandstone: { side: 'cut_red_sandstone', end: 'red_sandstone_top' },
  smooth_sandstone: 'sandstone_top',
  smooth_red_sandstone: 'red_sandstone_top',
  smooth_stone: { side: 'smooth_stone_slab_side', end: 'smooth_stone' },
  purpur: 'purpur_block',
  blackstone: { side: 'blackstone', end: 'blackstone_top' },
  light_weighted: 'gold_block',
  heavy_weighted: 'iron_block',
};

/** The skin of what a stair, slab, wall or button is made of, by the first part of its name: "oak", "stone_brick", "sandstone". */
export function material(name) {
  const m = plain(name);
  if (WOODS.includes(m)) return `${m}_planks`;
  return MATERIALS[m] ?? (/(brick|tile)$/.test(m) ? `${m}s` : m);
}
