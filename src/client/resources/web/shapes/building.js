// What most builds are made of: full blocks, slabs, stairs, walls, fences, panes, doors, trapdoors, carpets.

import {
  clear,
  colors,
  copper,
  FACING,
  FACING6,
  front,
  full,
  GRASS,
  LEAVES,
  material,
  on,
  plain,
  SIDES,
  STEMS,
  sided,
  through,
  WOODS,
  woods,
} from './palette.js';
import { along, box, cube, point, turn } from './quads.js';

const BOTH = { down: 'd', up: 'u', north: 'n', south: 's', west: 'w', east: 'e' };
const sides = (side, u = `${side}_top`, d = u) => ({ side, u, d });

/** A picture turned clockwise by quarters. */
const turned = (t, quarters) => [t, undefined, quarters];

/** Full blocks whose six faces aren't all "block/<their name>". */
const CUBES = {
  ancient_debris: sided('ancient_debris'),
  bookshelf: { side: 'bookshelf', end: 'oak_planks' },
  cartography_table: {
    u: 'cartography_table_top',
    d: 'dark_oak_planks',
    s: 'cartography_table_side1',
    w: 'cartography_table_side2',
    side: 'cartography_table_side3',
  },
  chiseled_quartz_block: sides('chiseled_quartz_block'),
  chiseled_red_sandstone: sides('chiseled_red_sandstone', 'red_sandstone_top'),
  chiseled_sandstone: sides('chiseled_sandstone', 'sandstone_top'),
  chiseled_tuff: sides('chiseled_tuff'),
  chiseled_tuff_bricks: sides('chiseled_tuff_bricks'),
  blackstone: sides('blackstone'),
  crafting_table: {
    u: 'crafting_table_top',
    d: 'oak_planks',
    n: 'crafting_table_front',
    w: 'crafting_table_front',
    side: 'crafting_table_side',
  },
  crimson_nylium: { side: 'crimson_nylium_side', u: 'crimson_nylium', d: 'netherrack' },
  cut_red_sandstone: sides('cut_red_sandstone', 'red_sandstone_top'),
  cut_sandstone: sides('cut_sandstone', 'sandstone_top'),
  dried_kelp_block: { side: 'dried_kelp_side', u: 'dried_kelp_top', d: 'dried_kelp_bottom' },
  fletching_table: {
    u: 'fletching_table_top',
    d: 'birch_planks',
    n: 'fletching_table_front',
    s: 'fletching_table_front',
    side: 'fletching_table_side',
  },
  lodestone: sided('lodestone'),
  magma_block: 'magma',
  melon: sided('melon'),
  pumpkin: sided('pumpkin'),
  quartz_block: sided('quartz_block'),
  red_sandstone: sides('red_sandstone', 'red_sandstone_top', 'red_sandstone_bottom'),
  reinforced_deepslate: sided('reinforced_deepslate', 'reinforced_deepslate_bottom'),
  sandstone: sides('sandstone', 'sandstone_top', 'sandstone_bottom'),
  smithing_table: {
    u: 'smithing_table_top',
    d: 'smithing_table_bottom',
    n: 'smithing_table_front',
    s: 'smithing_table_front',
    side: 'smithing_table_side',
  },
  smooth_quartz: 'quartz_block_bottom',
  smooth_red_sandstone: 'red_sandstone_top',
  smooth_sandstone: 'sandstone_top',
  snow_block: 'snow',
  warped_nylium: { side: 'warped_nylium_side', u: 'warped_nylium', d: 'netherrack' },
};

/** Pillars whose picture isn't "block/<name>" around and "block/<name>_top" at the ends. */
const PILLARS = {
  basalt: sided('basalt'),
  bone_block: sided('bone_block'),
  hay_block: sided('hay_block'),
  muddy_mangrove_roots: sided('muddy_mangrove_roots'),
  ochre_froglight: sided('ochre_froglight'),
  pearlescent_froglight: sided('pearlescent_froglight'),
  polished_basalt: sided('polished_basalt'),
  purpur_pillar: sided('purpur_pillar'),
  quartz_pillar: sided('quartz_pillar'),
  verdant_froglight: sided('verdant_froglight'),
};

function pillar(id) {
  const name = plain(id);
  const bark = name.replace(/_(wood|hyphae)$/, (_, w) => (w === 'wood' ? '_log' : '_stem'));
  return PILLARS[name] ?? (bark !== name ? bark : sides(name));
}

const trunks = (w) => {
  if (w === 'bamboo') return ['bamboo_block', 'stripped_bamboo_block'];
  const [log, wood] = STEMS[w] ? ['stem', 'hyphae'] : ['log', 'wood'];
  return [`${w}_${log}`, `stripped_${w}_${log}`, `${w}_${wood}`, `stripped_${w}_${wood}`];
};

/** The two steps of a stair that faces north with its low half down, as [x0, z0, x1, z1] of the upper half. */
const STEPS = {
  straight: [[0, 0, 16, 8]],
  outer_left: [[0, 0, 8, 8]],
  outer_right: [[8, 0, 16, 8]],
  inner_left: [
    [0, 0, 16, 8],
    [0, 8, 8, 16],
  ],
  inner_right: [
    [0, 0, 16, 8],
    [8, 8, 16, 16],
  ],
};

/** A rectangle on the ground made for north, turned to another side. */
function ground([x0, z0, x1, z1], facing) {
  let r = [x0, z0, x1, z1];
  for (let q = SIDES.indexOf(facing); q > 0; q--) r = [16 - r[3], r[0], 16 - r[1], r[2]];
  return r;
}

function stairs(skin, p) {
  const top = p.half === 'top';
  // Upside down, its top and bottom pictures trade places too.
  if (top && typeof skin === 'object') skin = { ...skin, u: skin.d ?? skin.end, d: skin.u ?? skin.end };
  const slab = box(top ? [0, 8, 0, 16, 16, 16] : [0, 0, 0, 16, 8, 16], skin);
  const steps = STEPS[p.shape].flatMap((r) => {
    const [x0, z0, x1, z1] = ground(r, p.facing);
    // The side that rests on the slab is never seen.
    const s = typeof skin === 'string' ? { side: skin, end: skin } : skin;
    return box([x0, top ? 0 : 8, z0, x1, top ? 8 : 16, z1], {
      ...s,
      u: s.u ?? s.end,
      d: s.d ?? s.end,
      [top ? 'u' : 'd']: null,
    });
  });
  return [...slab, ...steps];
}

function slab(skin, p) {
  return box([0, p.type === 'top' ? 8 : 0, 0, 16, p.type === 'bottom' ? 8 : 16, 16], skin);
}

/** Boxes made for the north side, one set for each side that connects. */
const toSides = (p, joined, boxes, skin) =>
  SIDES.filter((s) => joined(p[s])).flatMap((s) =>
    boxes.flatMap(([x0, y0, z0, x1, y1, z1]) => {
      const [a0, b0, a1, b1] = ground([x0, z0, x1, z1], s);
      return box([a0, y0, b0, a1, y1, b1], skin);
    }),
  );

const POST = [6, 0, 6, 10, 16, 10];
const RAILS = [
  [7, 6, 0, 9, 9, 6],
  [7, 12, 0, 9, 15, 6],
];
const fence = (skin, p) => [...box(POST, skin), ...toSides(p, on, RAILS, skin)];
function bambooFence(t, p) {
  const post = box(POST, { side: [t, [0, 0, 4, 16]], end: [t, [4, 0, 8, 4]] });
  const rails = RAILS.flatMap((r) => box(r, { side: [t, [9, 0, 15, 3]], end: [t, [9, 1, 15, 3], 1] }));
  return [...post, ...SIDES.filter((s) => on(p[s])).flatMap((s) => turn(rails, s))];
}

function wall(skin, p) {
  const s = typeof skin === 'string' ? skin : skin.side;
  const arm = (h) => toSides(p, (v) => v === (h === 16 ? 'tall' : 'low'), [[5, 0, 0, 11, h, 8]], s);
  return [...(on(p.up) ? box([4, 0, 4, 12, 16, 12], s) : []), ...arm(14), ...arm(16)];
}

/** A gate across the block from west to east; it opens to the way it faces. */
function gate(skin, p) {
  const y = on(p.in_wall) ? -3 : 0;
  const bars = on(p.open)
    ? [0, 14].flatMap((x) => [
        [x, 6 + y, 1, x + 2, 15 + y, 3],
        [x, 6 + y, 3, x + 2, 9 + y, 7],
        [x, 12 + y, 3, x + 2, 15 + y, 7],
      ])
    : [
        [6, 6 + y, 7, 10, 15 + y, 9],
        ...[2, 10].flatMap((x) => [
          [x, 6 + y, 7, x + 4, 9 + y, 9],
          [x, 12 + y, 7, x + 4, 15 + y, 9],
        ]),
      ];
  const posts = [0, 14].map((x) => [x, 5 + y, 7, x + 2, 16 + y, 9]);
  return turn(
    [...posts, ...bars].flatMap((b) => box(b, skin(b))),
    p.facing,
  );
}

/** Bamboo's gate has a picture of its own, the whole gate seen from the front. */
const bambooGate = (t, p) => {
  const y = on(p.in_wall) ? -3 : 0;
  return ([x0, y0, z0, x1, y1, z1]) => {
    const [v0, v1] = [18 + y - y1, 18 + y - y0];
    const across = [t, [x0, v0, x1, v1]];
    const along = [t, [z0, v0, z1, v1]];
    return { n: across, s: across, w: along, e: along, end: [t, [x0, 1, x1, 3]] };
  };
};

/** Glass: one picture across the block, the same through both sides, with a narrow picture of its own along the edges. */
function pane(id, p) {
  const glass = id.replace(/_pane$/, '');
  const edge = `${id}_top`;
  const strip = [edge, [7, 0, 9, 16]];
  const joined = SIDES.filter((s) => on(p[s]));
  const arms = joined.flatMap((s) => {
    const [a, b] = s === 'north' || s === 'east' ? [9, 16] : [7, 0];
    const end = [edge, [7, 0, 9, 7]];
    return turn(box([7, 0, 0, 9, 16, 7], { e: [glass, [a, 0, b, 16]], w: [glass, [b, 0, a, 16]], n: strip, end }), s);
  });
  const back = [glass, [9, 0, 7, 16]];
  const post = { n: back, s: glass, w: back, e: glass, end: [edge, [7, 7, 9, 9]] };
  for (const s of joined) post[s[0]] = null;
  return [...box([7, 0, 7, 9, 16, 9], post), ...arms];
}

/** Iron and copper bars are flat pictures, the same through both sides, each with a narrow edge of its own. */
function bars(id, p) {
  const t = plain(id);
  const joined = SIDES.filter((s) => on(p[s]));
  const caps = (z0, z1) => [0.01, 15.99].flatMap((y) => box([7, y, z0, 9, y, z1], { u: t, d: t }));
  const arm = (s) => {
    const [a, b] = s === 'north' || s === 'east' ? [8, 16] : [8, 0];
    const flat = box([8, 0, 0, 8, 16, 8], { e: [t, [a, 0, b, 16]], w: [t, [b, 0, a, 16]] });
    return turn([...flat, ...box([7, 0, 0, 9, 16, 0], { n: t }), ...caps(0, 7)], s);
  };
  const [near, far] = [
    [t, [7, 0, 9, 16]],
    [t, [9, 0, 7, 16]],
  ];
  const post = joined.length
    ? []
    : [...box([8, 0, 7, 8, 16, 9], { w: near, e: far }), ...box([7, 0, 8, 9, 16, 8], { n: near, s: far })];
  return [...caps(7, 9), ...post, ...joined.flatMap(arm)];
}

/**
 * A door's half. Closed, it stands along the side away from where it faces; open, it has swung to its hinge's side.
 * The picture's left edge is at the hinge on both faces.
 */
function door(id, p) {
  const t = `${plain(id)}_${p.half === 'upper' ? 'top' : 'bottom'}`;
  const left = p.hinge === 'left';
  const quarter = SIDES.indexOf(p.facing) + (on(p.open) ? (left ? 1 : 3) : 0);
  // Standing along the south side, its outside faces south, and a left hinge is at the west end. Opening swaps its faces.
  const west = left !== on(p.open);
  const [a, b] = west ? [0, 16] : [16, 0];
  const edge = [t, [0, 0, 3, 16]];
  const end = [t, [13, 0, 16, 16], 1];
  const leaf = box([0, 0, 13, 16, 16, 16], {
    s: [t, [a, 0, b, 16]],
    n: [t, [b, 0, a, 16]],
    side: edge,
    u: p.half === 'upper' ? end : null,
    d: p.half === 'lower' ? end : null,
  });
  return turn(leaf, quarter % 4);
}

function trapdoor(id, p) {
  const t = plain(id);
  const high = p.half === 'top';
  // These look the same from every side, so their picture isn't turned.
  const even = /^(oak|dark_oak|iron|copper|exposed|weathered|oxidized)/.test(t);
  const rim = [t, even ? [0, 16, 16, 13] : [0, 0, 16, 3]];
  const edge = [t, [3, 0, 0, 16]];
  if (on(p.open)) {
    const leaf = even ? t : [t, high ? [16, 0, 0, 16] : [0, 16, 16, 0]];
    return turn(box([0, 0, 13, 16, 16, 16], { n: leaf, s: leaf, side: edge, end: [t, [0, 3, 16, 0]] }), p.facing);
  }
  const y = high ? 13 : 0;
  const leaf = box([0, y, 0, 16, y + 3, 16], { side: rim, d: t, u: even ? t : [t, [0, 16, 16, 0]] });
  return even ? leaf : turn(leaf, p.facing);
}

function leaves(id) {
  const tint = LEAVES[id.replace('_leaves', '')];
  return cube(id, tint === undefined ? undefined : { tint });
}

function grassy(id, p) {
  const snow = on(p.snowy);
  if (id !== 'grass_block')
    return cube({
      side: snow ? 'grass_block_snow' : `${id}_side`,
      u: snow ? 'grass_block_top' : `${id}_top`,
      d: 'dirt',
    });
  const body = cube({ side: snow ? 'grass_block_snow' : 'grass_block_side', d: 'dirt' });
  const green = cube({ u: 'grass_block_top', side: snow ? null : 'grass_block_side_overlay' }, { tint: GRASS });
  return [...body, ...green];
}

/** Each of the six faces shows the cap, or the pores where another mushroom block adjoins it. */
const mushroom = (id, p) =>
  cube(Object.fromEntries(Object.entries(BOTH).map(([side, f]) => [f, on(p[side]) ? id : 'mushroom_block_inside'])));

const ORES = 'coal iron copper gold redstone emerald lapis diamond'.split(' ');
const STONY =
  'stone granite polished_granite diorite polished_diorite andesite polished_andesite cobblestone mossy_cobblestone stone_bricks mossy_stone_bricks cracked_stone_bricks chiseled_stone_bricks smooth_stone bricks';

/** One entry for each kind of block: [names, states, how it's drawn, what else the viewer needs to know]. */
export const BUILDING = [
  // A new full block goes in this list, and in CUBES if its faces differ.
  [
    `${STONY} dirt coarse_dirt rooted_dirt mud packed_mud mud_bricks bedrock sand red_sand gravel clay sponge wet_sponge
    ${ORES.filter((o) => o !== 'redstone')
      .flatMap((o) => [`${o}_ore`, `deepslate_${o}_ore`])
      .join(' ')}
    nether_gold_ore nether_quartz_ore ancient_debris coal_block iron_block gold_block redstone_block emerald_block lapis_block
    diamond_block netherite_block raw_iron_block raw_copper_block raw_gold_block quartz_block chiseled_quartz_block
    quartz_bricks smooth_quartz sandstone chiseled_sandstone cut_sandstone smooth_sandstone red_sandstone
    chiseled_red_sandstone cut_red_sandstone smooth_red_sandstone bookshelf obsidian crying_obsidian crafting_table
    snow_block packed_ice netherrack soul_sand soul_soil glowstone infested_stone infested_cobblestone
    infested_stone_bricks infested_mossy_stone_bricks infested_cracked_stone_bricks infested_chiseled_stone_bricks pumpkin
    melon resin_block resin_bricks chiseled_resin_bricks nether_bricks red_nether_bricks chiseled_nether_bricks
    cracked_nether_bricks end_stone end_stone_bricks prismarine prismarine_bricks dark_prismarine sea_lantern terracotta
    purpur_block magma_block nether_wart_block warped_wart_block dried_kelp_block cartography_table fletching_table
    smithing_table warped_nylium crimson_nylium shroomlight honeycomb_block lodestone blackstone polished_blackstone
    polished_blackstone_bricks cracked_polished_blackstone_bricks chiseled_polished_blackstone gilded_blackstone
    amethyst_block budding_amethyst tuff polished_tuff chiseled_tuff tuff_bricks chiseled_tuff_bricks sulfur
    polished_sulfur sulfur_bricks chiseled_sulfur cinnabar polished_cinnabar cinnabar_bricks chiseled_cinnabar calcite
    sculk dripstone_block moss_block pale_moss_block cobbled_deepslate polished_deepslate deepslate_tiles
    deepslate_bricks chiseled_deepslate cracked_deepslate_bricks cracked_deepslate_tiles smooth_basalt reinforced_deepslate
    bamboo_mosaic`,
    '',
    (id) => cube(CUBES[id] ?? plain(id)),
    full,
  ],
  [woods('%_planks'), '', cube, full],
  [colors('%_wool %_terracotta %_concrete %_concrete_powder'), '', cube, full],
  [
    ['%copper', '%cut_copper', '%chiseled_copper']
      .flatMap(copper)
      .map((id) => id.replace(/^(waxed_)?copper$/, '$1copper_block')),
    '',
    (id) => cube(plain(id)),
    full,
  ],
  [
    'tube brain bubble fire horn'.split(' ').flatMap((c) => [`${c}_coral_block`, `dead_${c}_coral_block`]),
    '',
    cube,
    full,
  ],
  [['glass', 'tinted_glass', 'ice', ...colors('%_stained_glass')], '', cube, clear],
  [copper('%copper_grate'), 'waterlogged', (id) => cube(plain(id)), clear],
  ['powder_snow', '', cube, { ...clear, ...through }],
  ['spawner test_instance_block', '', cube],
  ['blue_ice', '', cube, { ...full, ...clear }],
  ['mangrove_roots', 'waterlogged', () => cube(sided('mangrove_roots')), clear],
  ['grass_block podzol mycelium', 'snowy', grassy, full],
  ['redstone_ore deepslate_redstone_ore', 'lit', cube, full],
  [
    [...WOODS.flatMap(trunks), 'basalt', 'polished_basalt', 'quartz_pillar', 'hay_block', 'purpur_pillar', 'bone_block']
      .concat('deepslate infested_deepslate muddy_mangrove_roots'.split(' '))
      .concat('ochre_froglight verdant_froglight pearlescent_froglight'.split(' ')),
    'axis=y|x|z',
    (id, p) => along(cube(pillar(id)), p.axis),
    full,
  ],
  [
    'oak spruce birch jungle acacia cherry dark_oak pale_oak mangrove red_poplar orange_poplar yellow_poplar azalea flowering_azalea'
      .split(' ')
      .map((w) => `${w}_leaves`),
    'distance=7|1|2|3|4|5|6 persistent waterlogged',
    leaves,
  ],
  ['suspicious_sand suspicious_gravel', 'dusted=0-3', (id, p) => cube(`${id}_${p.dusted}`), full],
  [
    'red_mushroom_block brown_mushroom_block mushroom_stem',
    'down=true|false east=true|false north=true|false south=true|false up=true|false west=true|false',
    mushroom,
    full,
  ],
  [
    colors('%_glazed_terracotta'),
    FACING,
    // The picture is turned on each side so that four of them make a pattern.
    (id, p) =>
      turn(cube({ n: turned(id, 3), s: turned(id, 1), w: turned(id, 2), e: id, end: turned(id, 2) }), p.facing),
    full,
  ],
  [
    'carved_pumpkin jack_o_lantern',
    FACING,
    (id, p) => turn(cube(front(id, 'pumpkin_side', 'pumpkin_top')), p.facing),
    full,
  ],
  [
    'loom',
    FACING,
    (_, p) => turn(cube({ n: 'loom_front', side: 'loom_side', u: 'loom_top', d: 'loom_bottom' }), p.facing),
    full,
  ],
  [
    'furnace blast_furnace smoker',
    `${FACING} lit`,
    (id, p) =>
      turn(
        cube({
          ...front(`${id}_front${on(p.lit) ? '_on' : ''}`, `${id}_side`, `${id}_top`),
          d: id === 'smoker' ? 'smoker_bottom' : `${id}_top`,
        }),
        p.facing,
      ),
    full,
  ],
  [
    'bee_nest beehive',
    `${FACING} honey_level=0-5`,
    (id, p) => {
      const f = `${id}_front${p.honey_level === '5' ? '_honey' : ''}`;
      const ends = id === 'beehive' ? { end: 'beehive_end' } : { u: 'bee_nest_top', d: 'bee_nest_bottom' };
      return turn(cube({ n: f, side: `${id}_side`, ...ends }), p.facing);
    },
    full,
  ],
  [
    'chiseled_bookshelf',
    `${FACING} ${[0, 1, 2, 3, 4, 5].map((n) => `slot_${n}_occupied`).join(' ')}`,
    (_, p) => {
      // Six places for books on the front: three above, three below, numbered from its top left.
      const slots = [0, 1, 2, 3, 4, 5].flatMap((n) => {
        const [x0, x1] = [
          [0, 5],
          [5, 11],
          [11, 16],
        ][n % 3];
        const y = n < 3 ? 8 : 0;
        const t = `chiseled_bookshelf_${on(p[`slot_${n}_occupied`]) ? 'occupied' : 'empty'}`;
        return box([16 - x1, y, 0, 16 - x0, y + 8, 0], { n: t });
      });
      const rest = cube({
        s: 'chiseled_bookshelf_side',
        w: 'chiseled_bookshelf_side',
        e: 'chiseled_bookshelf_side',
        end: 'chiseled_bookshelf_top',
      });
      return turn([...rest, ...slots], p.facing);
    },
    full,
  ],
  [
    'barrel',
    `${FACING6} open`,
    (_, p) =>
      point(cube({ side: 'barrel_side', u: `barrel_top${on(p.open) ? '_open' : ''}`, d: 'barrel_bottom' }), p.facing),
    full,
  ],
  [
    woods('%_stairs')
      .concat(colors('%_wool_stairs %_concrete_stairs'), copper('%cut_copper_stairs'))
      .concat(
        `stone cobblestone mossy_cobblestone stone_brick mossy_stone_brick granite polished_granite diorite polished_diorite
        andesite polished_andesite brick mud_brick resin_brick nether_brick red_nether_brick sandstone smooth_sandstone
        red_sandstone smooth_red_sandstone quartz smooth_quartz bamboo_mosaic prismarine prismarine_brick dark_prismarine
        purpur end_stone_brick blackstone polished_blackstone polished_blackstone_brick tuff polished_tuff tuff_brick sulfur
        polished_sulfur sulfur_brick cinnabar polished_cinnabar cinnabar_brick cobbled_deepslate polished_deepslate
        deepslate_tile deepslate_brick`
          .split(/\s+/)
          .map((m) => `${m}_stairs`),
      ),
    `${FACING} half=bottom|top shape=straight|inner_left|inner_right|outer_left|outer_right waterlogged`,
    (id, p) => stairs(material(id.replace('_stairs', '')), p),
  ],
  [
    woods('%_slab')
      .concat(colors('%_wool_slab %_concrete_slab'), copper('%cut_copper_slab'))
      .concat(
        `stone smooth_stone cobblestone mossy_cobblestone stone_brick mossy_stone_brick granite polished_granite diorite
        polished_diorite andesite polished_andesite brick mud_brick resin_brick nether_brick red_nether_brick sandstone
        smooth_sandstone cut_sandstone red_sandstone smooth_red_sandstone cut_red_sandstone quartz smooth_quartz
        bamboo_mosaic petrified_oak prismarine prismarine_brick dark_prismarine purpur end_stone_brick blackstone
        polished_blackstone polished_blackstone_brick tuff polished_tuff tuff_brick sulfur polished_sulfur sulfur_brick
        cinnabar polished_cinnabar cinnabar_brick cobbled_deepslate polished_deepslate deepslate_tile deepslate_brick`
          .split(/\s+/)
          .map((m) => `${m}_slab`),
      ),
    'type=bottom|top|double waterlogged',
    (id, p) => slab(material(id.replace('_slab', '')), p),
    { opaque: (p) => p.type === 'double' },
  ],
  [
    `cobblestone mossy_cobblestone stone_brick mossy_stone_brick granite diorite andesite brick mud_brick resin_brick
    nether_brick red_nether_brick sandstone red_sandstone prismarine end_stone_brick blackstone polished_blackstone
    polished_blackstone_brick tuff polished_tuff tuff_brick sulfur polished_sulfur sulfur_brick cinnabar polished_cinnabar
    cinnabar_brick cobbled_deepslate polished_deepslate deepslate_tile deepslate_brick`
      .split(/\s+/)
      .map((m) => `${m}_wall`),
    'east=none|low|tall north=none|low|tall south=none|low|tall up=true|false waterlogged west=none|low|tall',
    (id, p) => wall(material(id.replace('_wall', '')), p),
    { through: (p) => !on(p.up) && SIDES.every((s) => p[s] === 'none') },
  ],
  [
    [...woods('%_fence'), 'nether_brick_fence'],
    'east north south waterlogged west',
    (id, p) => (id === 'bamboo_fence' ? bambooFence(id, p) : fence(material(id.replace('_fence', '')), p)),
  ],
  [
    woods('%_fence_gate'),
    `${FACING} in_wall open powered`,
    (id, p) => {
      const planks = material(id.replace('_fence_gate', ''));
      return gate(id === 'bamboo_fence_gate' ? bambooGate(id, p) : () => planks, p);
    },
    { through: (p) => on(p.open) },
  ],
  [['glass_pane', ...colors('%_stained_glass_pane')], 'east north south waterlogged west', pane, clear],
  [['iron_bars', ...copper('%copper_bars')], 'east north south waterlogged west', bars, clear],
  [
    [...woods('%_door'), 'iron_door', ...copper('%copper_door')],
    `${FACING} half=lower|upper hinge=left|right open powered`,
    door,
  ],
  [
    [...woods('%_trapdoor'), 'iron_trapdoor', ...copper('%copper_trapdoor')],
    `${FACING} half=bottom|top open powered waterlogged`,
    trapdoor,
  ],
  [colors('%_carpet'), '', (id) => box([0, 0, 0, 16, 1, 16], id.replace('_carpet', '_wool'))],
  ['moss_carpet', '', () => box([0, 0, 0, 16, 1, 16], 'moss_block')],
  [
    'snow',
    'layers=1-8',
    (_, p) => box([0, 0, 0, 16, p.layers * 2, 16], 'snow'),
    { opaque: (p) => p.layers === '8', through: (p) => p.layers === '1' },
  ],
  ['dirt_path', '', () => box([0, 0, 0, 16, 15, 16], { side: 'dirt_path_side', u: 'dirt_path_top', d: 'dirt' })],
  [
    'farmland',
    'moisture=0-7',
    (_, p) =>
      box([0, 0, 0, 16, 15, 16], { side: 'dirt', d: 'dirt', u: `farmland${p.moisture === '7' ? '_moist' : ''}` }),
  ],
];
