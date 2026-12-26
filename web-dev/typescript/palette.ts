// The names blocks are made from, the textures they share and Litescape's own colors for what the game colors by biome.

const COLORS =
  'white orange magenta light_blue yellow lime pink gray light_gray cyan purple blue brown green red black'.split(' ');
export const WOODS =
  'oak spruce birch jungle acacia cherry dark_oak pale_oak mangrove poplar bamboo crimson warped'.split(' ');
export const STEMS = { crimson: 'stem', warped: 'stem' };
const AGES = ['', 'exposed_', 'weathered_', 'oxidized_'];

/** "%_wool" for every color: white_wool, orange_wool, … */
const fill = (list: readonly string[]) => (pattern: string) =>
  pattern.split(' ').flatMap((p) => list.map((w) => p.replaceAll('%', w)));
export const colors = fill(COLORS);
export const woods = fill(WOODS);
/** "%copper_grate" for every age of copper, waxed or not. */
export const copper = fill(['', 'waxed_'].flatMap((w) => AGES.map((a) => w + a)));

/** Waxed copper and infested stone look like the block they're made from. */
export const plain = (id: string) => id.replace(/^(waxed|infested)_/, '');

/** A property's value, "true" or "false" in a block's state. */
export const on = (v?: string) => v === 'true';
export const SIDES = ['north', 'east', 'south', 'west'];
export const OPPOSITE = { north: 'south', south: 'north', east: 'west', west: 'east' };

// Properties many blocks have, with the default first.
export const FACING = 'facing=north|south|west|east';
export const FACING6 = 'facing=north|east|south|west|up|down';
export const FACING_UP = 'facing=up|north|east|south|west|down';

// What the viewer needs to know about a block (index.js).
export const full = { opaque: true };
export const clear = { selfCull: true };
export const through = { through: true };

/** For a quad that's as bright whichever way it faces. */
export const flat = { flat: true };

/** A cube's faces: a front, sides and ends. */
export const front = (f: string, side: string, end = side) => ({ n: f, side, end });
/** "x_side" around, "x_top" above and "x_top" or `d` below. */
export const sided = (id: string, d = `${id}_top`) => ({ side: `${id}_side`, u: `${id}_top`, d });

// Grass, leaves and water have gray textures that the game colors by biome. These are one mild green summer for everywhere.
export const GRASS = 0x86b953;
export const WATER = 0x3f78dc;
export const LILY = 0x62b04a;
export const LITTER = 0xa0703c;
export const LEAVES = {
  oak: 0x6cb53c,
  jungle: 0x55a92f,
  acacia: 0x7aa63a,
  dark_oak: 0x55922f,
  mangrove: 0x86ad43,
  spruce: 0x5c9163,
  birch: 0x84a556,
};

const mix = (a: number, b: number, k: number) =>
  [16, 8, 0].reduce((c, s) => c | (Math.round(((a >> s) & 255) * (1 - k) + ((b >> s) & 255) * k) << s), 0);
/** Redstone dust, from unpowered to full power. */
export const dust = (power: number) => (power === 0 ? 0x520505 : mix(0x780808, 0xff3214, power / 15));
/** A melon or pumpkin stem, from a green sprout to a ripe yellow one. */
export const stem = (age: number) => mix(0x2fc02c, 0xdcc228, age / 7);

/** Banners' colors, the same as the patterns on them have (desktop/blockentities.js, the mod's Lit.java). */
export const DYES = {
  white: 0xf9fffe,
  orange: 0xf9801d,
  magenta: 0xc74ebd,
  light_blue: 0x3ab3da,
  yellow: 0xfed83d,
  lime: 0x80c71f,
  pink: 0xf38baa,
  gray: 0x474f52,
  light_gray: 0x9d9d97,
  cyan: 0x169c9c,
  purple: 0x8932b8,
  blue: 0x3c44aa,
  brown: 0x835432,
  green: 0x5e7c16,
  red: 0xb02e26,
  black: 0x1d1d21,
};

type Material = string | { side: string; end: string } | { side: string; u: string; d: string };
const MATERIALS: Partial<Record<string, Material>> = {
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
export function material(name: string) {
  const m = plain(name);
  if (WOODS.includes(m)) return `${m}_planks`;
  return MATERIALS[m] ?? (/(brick|tile)$/.test(m) ? `${m}s` : m);
}
