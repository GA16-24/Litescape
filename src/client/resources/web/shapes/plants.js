// What grows: flowers, grass, crops, vines, coral and fungi, and the other flat pictures that stand like a plant.

import { FACING, FACING_UP, flat, GRASS, LEAVES, LILY, LITTER, on, SIDES, stem, through } from './palette.js';
import { box, cube, inside, lay, mat, point, sheet, shift, spin, turn } from './quads.js';

const FACES = ['down', 'up', 'north', 'south', 'west', 'east'];
const green = { flat: true, tint: GRASS };

/** Two pictures crossed corner to corner, as tall as `h`. */
const cross = (t, look = flat, h = 16) => [
  ...sheet([0.8, 0.8, 15.2, 15.2], [0, h], t, [0, 16 - h, 16, 16], look),
  ...sheet([0.8, 15.2, 15.2, 0.8], [0, h], t, [0, 16 - h, 16, 16], look),
];

/** The same, 16 pixels wide instead of reaching the corners. */
const narrow = (t) => [
  ...sheet([2.35, 2.35, 13.65, 13.65], [0, 16], t, [0, 0, 16, 16], flat),
  ...sheet([2.35, 13.65, 13.65, 2.35], [0, 16], t, [0, 0, 16, 16], flat),
];

/** Four pictures in a grid, a quarter in from each side. Crops sink a pixel into the farmland. */
const grid = (t, y = -1) =>
  [4, 12].flatMap((k) => [
    ...sheet([k, 0, k, 16], [y, y + 16], t, [0, 0, 16, 16], flat),
    ...sheet([0, k, 16, k], [y, y + 16], t, [0, 0, 16, 16], flat),
  ]);

/** A picture just off each wall, floor or ceiling it grows on. */
const clinging = (t, p, gap, look) => {
  const wall = box([0, 0, gap, 16, 16, gap], { n: [t, [16, 0, 0, 16]], s: t }, look);
  return FACES.filter((f) => on(p[f])).flatMap((f) =>
    f === 'up' ? lay(lay(lay(wall))) : f === 'down' ? lay(wall) : turn(wall, f),
  );
};

/** A clinging plant's state; one with no sides at all shows them all. */
const onAny = (p) => (FACES.some((f) => on(p[f])) ? p : Object.fromEntries(FACES.map((f) => [f, 'true'])));

/** A plant in the pot every potted plant shares: the pot's wall is a pixel thick and the dirt sits below its rim. */
const POT = [
  ...box([5, 0, 5, 6, 6, 11], 'flower_pot'),
  ...box([10, 0, 5, 11, 6, 11], 'flower_pot'),
  ...box([6, 0, 5, 10, 6, 6], { n: 'flower_pot', s: 'flower_pot', end: 'flower_pot' }),
  ...box([6, 0, 10, 10, 6, 11], { n: 'flower_pot', s: 'flower_pot', end: 'flower_pot' }),
  ...box([6, 0, 6, 10, 4, 10], { u: 'dirt', d: 'flower_pot' }),
];
const potCross = (t, look = flat) => [
  ...sheet([2.6, 2.6, 13.4, 13.4], [4, 16], t, [0, 0, 16, 16], look),
  ...sheet([2.6, 13.4, 13.4, 2.6], [4, 16], t, [0, 0, 16, 16], look),
];

function potted(id) {
  const plant = id.replace('potted_', '');
  if (plant === 'cactus')
    return [...POT, ...box([6, 4, 6, 10, 16, 10], { side: ['cactus_side', [6, 0, 10, 12]], u: 'cactus_top' })];
  if (plant === 'bamboo')
    return [
      ...POT,
      ...box([7, 0, 7, 9, 16, 9], { side: ['bamboo_stalk', [6, 0, 8, 16]], u: ['bamboo_stalk', [14, 0, 16, 2]] }),
      ...sheet([0, 8, 16, 8], [2, 18], 'bamboo_singleleaf', [16, 0, 0, 16]),
    ];
  if (plant.endsWith('azalea_bush')) {
    const t = `potted_${plant}`;
    const leaf = [4, 4, 12, 12];
    return [
      ...POT,
      ...mat(16, `${t}_top`, undefined, leaf),
      ...box([4, 8, 4, 12, 16, 12], { side: [`${t}_side`, [4, 5, 12, 13]] }),
      ...sheet([4, 4, 12, 12], [4, 16], `${t}_plant`, [4, 0, 12, 12]),
      ...sheet([4, 12, 12, 4], [4, 16], `${t}_plant`, [4, 0, 12, 12]),
    ];
  }
  const t = /^(crimson|warped)_roots$/.test(plant) ? `${plant}_pot` : plant;
  const glow = plant === 'open_eyeblossom' ? potCross('open_eyeblossom_emissive') : [];
  return [...POT, ...potCross(t, plant === 'fern' ? green : flat), ...glow];
}

/** Petals and litter cover one to four quarters of the block, starting in its northwest. */
const QUARTERS = [
  [0, 0, 8, 8],
  [0, 8, 8, 16],
  [8, 8, 16, 16],
  [8, 0, 16, 8],
];
function petals(id, p) {
  const some = QUARTERS.slice(0, p.flower_amount);
  // The four stand at slightly different heights.
  const heads = some.flatMap((q, k) => mat([2.99, 1, 2, 2][k], id, flat, q));
  const stems = some.flatMap(([x0, z0, x1, z1], k) => {
    const [x, z, h] = [(x0 + x1) / 2, (z0 + z1) / 2, [3, 1, 2, 2][k]];
    const look = id === 'wildflowers' || id === 'pink_petals' ? green : flat;
    return [
      ...sheet([x - 1, z - 1, x + 1, z + 1], [0, h], `${id}_stem`, [0, 4, 1, 4 + h], look),
      ...sheet([x - 1, z + 1, x + 1, z - 1], [0, h], `${id}_stem`, [0, 4, 1, 4 + h], look),
    ];
  });
  return turn([...heads, ...stems], p.facing);
}

const litter = (p) =>
  turn(
    QUARTERS.slice(0, p.segment_amount).flatMap((q) => mat(0.25, 'leaf_litter', { flat: true, tint: LITTER }, q)),
    p.facing,
  );

/** Coral fans lean out from the middle of the floor, or up and down from a wall. */
const fan = (t) => [0, 1, 2, 3].flatMap((q) => turn(spin(shift(mat(0, t, flat), 0, 0, -8), 'x', 22.5, [8, 0, 8]), q));
const wallFan = (t, p) =>
  turn(
    [22.5, -22.5].flatMap((a) => spin(mat(8, t, flat), 'x', a, [8, 8, 14])),
    p.facing,
  );

const flames = (t, look = flat) => {
  const high = [0, 22.4];
  const wall = sheet([0, 0.01, 16, 0.01], high, t, [0, 0, 16, 16], look);
  const lean = spin(sheet([0, 8.8, 16, 8.8], high, t, [0, 0, 16, 16], look), 'x', -22.5, [8, 8, 8]);
  return { wall, floor: [0, 1, 2, 3].flatMap((q) => turn([...wall, ...lean], q)) };
};
function fire(p) {
  const { wall, floor } = flames('fire_0');
  const sides = SIDES.filter((s) => on(p[s]));
  if (!sides.length && !on(p.up)) return floor;
  const above = on(p.up)
    ? [0, 1].flatMap((q) => turn(spin(mat(16, 'fire_0', flat), 'x', q ? 22.5 : -22.5, [8, 16, 8]), q))
    : [];
  return [...sides.flatMap((s) => turn(wall, s)), ...above];
}

function bamboo(p) {
  const r = p.age === '1' ? 1.5 : 1;
  const w = r * 2;
  const stalk = box([8 - r, 0, 8 - r, 8 + r, 16, 8 + r], {
    side: ['bamboo_stalk', [0, 0, w, 16]],
    end: ['bamboo_stalk', [13, 0, 13 + w, w]],
  });
  const t = `bamboo_${p.leaves}_leaves`;
  const leaf =
    p.leaves === 'none'
      ? []
      : [
          ...sheet([0.8, 8, 15.2, 8], [0, 16], t, [0, 0, 16, 16], flat),
          ...sheet([8, 0.8, 8, 15.2], [0, 16], t, [0, 0, 16, 16], flat),
        ];
  return [...stalk, ...leaf];
}

function azalea(t) {
  const sides = box([0, 5, 0, 16, 16, 16], { side: `${t}_side` });
  return [...mat(15.99, `${t}_top`), ...sides, ...inside(sides), ...cross('azalea_plant')];
}

const TILT = { none: 0, unstable: 0, partial: -22.5, full: -45 };
function dripleaf(p) {
  const leaf = [
    ...mat(15, 'big_dripleaf_top'),
    ...box([0, 11, 0, 16, 15, 0], {
      n: ['big_dripleaf_tip', [0, 0, 16, 4]],
      s: ['big_dripleaf_tip', [16, 0, 0, 4]],
    }),
    ...box([0, 11, 0, 16, 15, 16], {
      w: ['big_dripleaf_side', [0, 0, 16, 4]],
      e: ['big_dripleaf_side', [16, 0, 0, 4]],
    }),
  ];
  return turn([...spin(leaf, 'x', TILT[p.tilt], [8, 15, 16]), ...thin('big_dripleaf_stem', 15)], p.facing);
}
/** A dripleaf's stalk: two narrow crossed strips, toward the back of the block. */
const thin = (t, h, z = 12) => [
  ...sheet([5, z - 3, 11, z + 3], [0, h], t, [3, 0, 13, h], flat),
  ...sheet([5, z + 3, 11, z - 3], [0, h], t, [3, 0, 13, h], flat),
];
function smallDripleaf(p) {
  if (p.half === 'lower') return turn(cross('small_dripleaf_stem_bottom'), p.facing);
  // Three leaves at stepped heights.
  const leaf = (x, z, y) => [
    ...box([x, y - 1, z, x + 7, y, z + 7], {
      u: ['small_dripleaf_top', [0, 0, 8, 8]],
      d: ['small_dripleaf_top', [0, 8, 8, 0]],
      side: ['small_dripleaf_side', [0, 0, 8, 1]],
    }),
  ];
  return turn(
    [...cross('small_dripleaf_stem_top', flat), ...leaf(8, 1, 3), ...leaf(1, 8, 8), ...leaf(1, 1, 12)],
    p.facing,
  );
}

function sunflower(p) {
  if (p.half === 'lower') return cross('sunflower_bottom');
  const disc = box(
    [9.6, -1, 1, 9.6, 15, 15],
    { e: ['sunflower_front', [0, 0, 16, 16]], w: ['sunflower_back', [0, 0, 16, 16]] },
    flat,
  );
  return [...cross('sunflower_top', flat, 8), ...spin(disc, 'z', 22.5, [8, 8, 8])];
}

const CROP_STAGE = {
  wheat: [0, 1, 2, 3, 4, 5, 6, 7],
  carrots: [0, 0, 1, 1, 2, 2, 2, 3],
  potatoes: [0, 0, 1, 1, 2, 2, 2, 3],
  beetroots: [0, 1, 2, 3],
  nether_wart: [0, 1, 1, 2],
};

/** A melon or pumpkin stem, two pixels taller each time it grows. Its picture is cut off from the bottom up. */
function sprout(t, age) {
  const look = { flat: true, tint: stem(age) };
  const h = age * 2 + 1;
  return [
    [0, 0, 16, 16],
    [0, 16, 16, 0],
  ].flatMap((at) => sheet(at, [-1, h], t, [0, 0, 16, h + 1], look));
}

function attached(id, p) {
  // Half grown, with the stalk bent over to the fruit.
  const stalk = box([8, 0, 0, 8, 16, 16], { w: id, e: [id, [16, 0, 0, 16]] }, { flat: true, tint: stem(7) });
  return turn([...stalk, ...sprout(id.replace('attached_', ''), 3).map((q) => ({ ...q, tint: stem(7) }))], p.facing);
}

function pitcherCrop(p) {
  const lower = p.half === 'lower';
  const pod = {
    u: ['pitcher_crop_top', [3, 3, 13, 13]],
    side: ['pitcher_crop_side', [3, 10, 13, 16]],
    d: ['pitcher_crop_bottom', [3, 3, 13, 13]],
  };
  if (p.age === '0')
    return lower
      ? box([5, -1, 5, 11, 3, 11], {
          u: ['pitcher_crop_top', [5, 5, 11, 11]],
          d: ['pitcher_crop_bottom', [5, 5, 11, 11]],
          side: ['pitcher_crop_side', [3, 10, 9, 14]],
        })
      : [];
  if (lower)
    return [...box([3, -1, 3, 13, 5, 13], pod), ...shift(narrow(`pitcher_crop_bottom_stage_${p.age}`), 0, 5, 0)];
  return +p.age >= 3 ? shift(narrow(`pitcher_crop_top_stage_${p.age}`), 0, 5, 0) : [];
}

function chorusFlower(p) {
  const t = p.age === '5' ? 'chorus_flower_dead' : 'chorus_flower';
  return [
    ...box([2, 0, 2, 14, 14, 14], { d: 'chorus_plant', side: 'chorus_plant' }),
    ...box([2, 14, 2, 14, 16, 14], { u: t, side: 'chorus_plant' }),
    ...[0, 1, 2, 3].flatMap((q) =>
      turn(box([2, 2, 0, 14, 14, 2], { n: t, side: 'chorus_plant', end: 'chorus_plant' }), q),
    ),
  ];
}
const chorus = (p) => [
  ...box([4, 4, 4, 12, 12, 12], 'chorus_plant'),
  ...FACES.filter((f) => on(p[f])).flatMap((f) => point(box([4, 12, 4, 12, 16, 12], 'chorus_plant'), f)),
];

const cactus = () => [
  ...cube({ u: 'cactus_top', d: 'cactus_bottom' }),
  ...box([0, 0, 1, 16, 16, 15], { n: 'cactus_side', s: 'cactus_side' }),
  ...box([1, 0, 0, 15, 16, 16], { w: 'cactus_side', e: 'cactus_side' }),
];

/** Cocoa pods hang from a jungle log, bigger with age: [size, height]. */
const PODS = [
  [4, 5],
  [6, 7],
  [8, 9],
];
function cocoa(p) {
  const [w, h] = PODS[p.age];
  const t = `cocoa_stage${p.age}`;
  const x = 8 - w / 2;
  const u = p.age === '2' ? 8 : 15 - w;
  const pod = box([x, 12 - h, 1, x + w, 12, 1 + w], { end: [t, [0, 0, w, w]], side: [t, [u, 4, u + w, 4 + h]] });
  const stalk = box([8, 12, 0, 8, 16, 4], { w: [t, [16, 0, 12, 4]], e: [t, [12, 0, 16, 4]] });
  return turn([...pod, ...stalk], p.facing);
}

const mirrored = ([t, [u0, v0, u1, v1]]) => [t, [u1, v0, u0, v1]];

/** A shelf mushroom: a cap standing out from the wall on a short foot. Its picture is twice the usual size. */
function shelfMushroom(p) {
  const [w, h, d, y, footWidth, footDepth, footHeight, footV] =
    p.age === '0' ? [10, 2, 7, 9, 6, 4, 1, 18] : [14, 3, 10, 8, 8, 6, 2, 26];
  const uv = (x, v, dx, dy) => [`shelf_mushroom_stage${p.age}`, [x / 2, v / 2, (x + dx) / 2, (v + dy) / 2]];
  const cap = box([8 - w / 2, y, 16 - d, 8 + w / 2, y + h, 16], {
    u: [...uv(0, 0, w, d), 2],
    d: [...uv(0, d, w, d), 2],
    w: mirrored(uv(w, 0, d, h)),
    e: uv(w, h, d, h),
    n: uv(w, 2 * h, w, h),
    s: uv(w, 3 * h, w, h),
  });
  const foot = box([8 - footWidth / 2, y - footHeight, 16 - footDepth, 8 + footWidth / 2, y, 16], {
    d: uv(0, footV, footWidth, footDepth),
    side: uv(0, footV, footWidth, footHeight),
  });
  return turn([...cap, ...foot], p.facing);
}

/** A seedling under its leaf, three pixels longer each time it grows: a stick, a crown and the green it hangs. */
function propagule(t, age) {
  const length = 4 + 3 * age;
  const green = Math.min(10, length - 3);
  const top = 16 - length + green;
  return [
    ...box([7, top, 7, 9, 16, 9], { side: [t, [0, 3, 2, 3 + 16 - top]] }),
    ...box([7, top - green, 7, 9, top, 9], { side: [t, [3, 10 - green, 5, 10]], d: [t, [0, 10, 2, 12]] }),
    ...sheet([6, 6, 10, 10], [top - 1, top + 1], t, [6, 3, 10, 5], flat),
    ...sheet([6, 10, 10, 6], [top - 1, top + 1], t, [6, 3, 10, 5], flat),
  ];
}

const mossCarpet = (p) => [
  ...(on(p.bottom) ? box([0, 0, 0, 16, 1, 16], 'pale_moss_carpet') : []),
  ...SIDES.filter((s) => p[s] !== 'none').flatMap((s) =>
    turn(sheet([0, 0.1, 16, 0.1], [0, 16], `pale_moss_carpet_side_${p[s] === 'tall' ? 'tall' : 'small'}`), s),
  ),
];

const sporeBlossom = () => [
  ...box([1, 15.9, 1, 15, 15.9, 15], { d: 'spore_blossom_base', u: 'spore_blossom_base' }),
  ...[0, 1, 2, 3].flatMap((q) =>
    turn(spin(shift(mat(15.7, 'spore_blossom', flat), 0, 0, -8), 'x', -22.5, [8, 15.7, 8]), q),
  ),
];

/** Sea pickles, by how many: [x, z, height]. Under water each has a tuft on top. */
const PICKLES = [
  [[6, 6, 6]],
  [
    [3, 3, 6],
    [8, 8, 6],
  ],
  [
    [6, 9, 6],
    [2, 2, 6],
    [8, 4, 6],
  ],
  [
    [2, 2, 6],
    [9, 10, 6],
    [9, 2, 6],
    [2, 8, 7],
  ],
];
const pickles = (p) =>
  PICKLES[p.pickles - 1].flatMap(([x, z, h]) => {
    const t = 'sea_pickle';
    const body = box([x, 0, z, x + 4, h, z + 4], {
      side: [t, [4, 5, 8, 5 + h]],
      d: [t, [8, 1, 12, 5]],
      u: [t, [4, 1, 8, 5]],
    });
    const tuft = on(p.waterlogged)
      ? [
          ...sheet([x + 0.5, z + 0.5, x + 3.5, z + 3.5], [h - 0.8, h + 4.2], t, [1, 0, 3, 5], flat),
          ...sheet([x + 0.5, z + 3.5, x + 3.5, z + 0.5], [h - 0.8, h + 4.2], t, [13, 0, 15, 5], flat),
        ]
      : [];
    return [...body, ...tuft];
  });

/** Turtle eggs: [x, z, width, height, where in the picture]. */
const EGGS = [
  [5, 4, 4, 7, [0, 0]],
  [1, 7, 3, 5, [6, 7]],
  [11, 7, 3, 4, [8, 0]],
  [6, 9, 4, 4, [0, 11]],
];
function eggs(p) {
  const t = `turtle_egg${['', '_slightly_cracked', '_very_cracked'][p.hatch]}`;
  return EGGS.slice(0, p.eggs).flatMap(([x, z, w, h, [u, v]]) =>
    box([x, 0, z, x + w, h, z + w], { end: [t, [u, v, u + w, v + w]], side: [t, [1, 4, 1 + w, 4 + h]] }),
  );
}

const names = (text) => text.split(/\s+/);
const FLOWERS = names(
  `dandelion golden_dandelion torchflower poppy blue_orchid allium azure_bluet red_tulip orange_tulip white_tulip
  pink_tulip oxeye_daisy cornflower wither_rose lily_of_the_valley`,
);
const SAPLINGS = names('oak spruce birch jungle acacia cherry dark_oak pale_oak poplar').map((w) => `${w}_sapling`);
const CORALS = names('tube brain bubble fire horn').flatMap((c) => [c, `dead_${c}`]);
const spikes = (id, p) => cross(`${id}_${p.vertical_direction}_${p.thickness}`);
const vines = 'age=0-25';

export const PLANTS = [
  [
    [
      ...FLOWERS,
      ...names('dead_bush red_shrub short_dry_grass tall_dry_grass brown_mushroom red_mushroom cactus_flower'),
      ...names(
        'warped_fungus crimson_fungus warped_roots crimson_roots nether_sprouts closed_eyeblossom weeping_vines_plant twisting_vines_plant kelp_plant',
      ),
    ],
    '',
    (id) => cross(id),
    through,
  ],
  ['cobweb', '', (id) => cross(id), through],
  ['short_grass fern bush', '', (id) => cross(id, green), through],
  ['bamboo_sapling', '', () => cross('bamboo_stage0'), through],
  ['open_eyeblossom', '', (id) => [...cross(id), ...cross(`${id}_emissive`)], through],
  ['firefly_bush', '', (id) => [...cross(id), ...cross(`${id}_emissive`)], through],
  ['seagrass', '', (id) => grid(id, 0), through],
  [SAPLINGS, 'stage=0-1', (id) => cross(id), through],
  [
    'mangrove_propagule',
    'age=0-4 hanging stage=0-1 waterlogged',
    (id, p) => (on(p.hanging) ? propagule(`${id}_hanging`, +p.age) : cross(id)),
    through,
  ],
  ['sweet_berry_bush', 'age=0-3', (id, p) => cross(`${id}_stage${p.age}`), through],
  ['sugar_cane', 'age=0-15', (id) => cross(id, green), through],
  ['kelp weeping_vines twisting_vines', vines, (id) => cross(id), through],
  ['cave_vines', `${vines} berries`, (id, p) => cross(on(p.berries) ? `${id}_lit` : id), through],
  ['cave_vines_plant', 'berries', (id, p) => cross(on(p.berries) ? `${id}_lit` : id), through],
  ['pale_hanging_moss', 'tip=true|false', (id, p) => cross(on(p.tip) ? `${id}_tip` : id), through],
  ['hanging_roots', 'waterlogged', (id) => cross(id), through],
  ['torchflower_crop', 'age=0-1', (id, p) => cross(`${id}_stage${p.age}`), through],
  [CORALS.map((c) => `${c}_coral`), 'waterlogged=true|false', (id) => cross(id), through],
  [CORALS.map((c) => `${c}_coral_fan`), 'waterlogged=true|false', fan, through],
  [
    CORALS.map((c) => `${c}_coral_wall_fan`),
    `${FACING} waterlogged=true|false`,
    (id, p) => wallFan(id.replace('_wall', ''), p),
    through,
  ],
  [
    'tall_grass large_fern',
    'half=lower|upper',
    (id, p) => cross(`${id}_${p.half === 'upper' ? 'top' : 'bottom'}`, green),
    through,
  ],
  [
    'lilac rose_bush peony',
    'half=lower|upper',
    (id, p) => cross(`${id}_${p.half === 'upper' ? 'top' : 'bottom'}`),
    through,
  ],
  [
    'pitcher_plant',
    'half=lower|upper',
    // The grown crop's picture, down on the ground where the crop has its pod.
    (_, p) => shift(narrow(`pitcher_crop_${p.half === 'upper' ? 'top' : 'bottom'}_stage_4`), 0, -5, 0),
    through,
  ],
  ['tall_seagrass', 'half=lower|upper', (id, p) => grid(`${id}_${p.half === 'upper' ? 'top' : 'bottom'}`, 0), through],
  ['sunflower', 'half=lower|upper', (_, p) => sunflower(p), through],
  ['pitcher_crop', 'age=0-4 half=lower|upper', (_, p) => pitcherCrop(p), { through: (p) => p.half === 'upper' }],
  ['wheat carrots potatoes', 'age=0-7', (id, p) => grid(`${id}_stage${CROP_STAGE[id][p.age]}`), through],
  ['beetroots nether_wart', 'age=0-3', (id, p) => grid(`${id}_stage${CROP_STAGE[id][p.age]}`), through],
  ['pumpkin_stem melon_stem', 'age=0-7', (id, p) => sprout(id, +p.age), through],
  ['attached_pumpkin_stem attached_melon_stem', FACING, attached, through],
  [
    'pointed_dripstone sulfur_spike',
    'thickness=tip|tip_merge|frustum|middle|base vertical_direction=up|down waterlogged',
    spikes,
  ],
  [
    names('amethyst_cluster large_amethyst_bud medium_amethyst_bud small_amethyst_bud'),
    `${FACING_UP} waterlogged`,
    (id, p) => point(cross(id), p.facing),
  ],
  ['vine', 'east north south up west', (_, p) => clinging('vine', p, 0.8, { tint: LEAVES.oak }), through],
  [
    'glow_lichen resin_clump sculk_vein',
    'down east north south up waterlogged west',
    (id, p) => clinging(id, onAny(p), 0.1),
    through,
  ],
  ['lily_pad', '', () => mat(0.25, 'lily_pad', { tint: LILY })],
  ['frogspawn', '', () => mat(0.25, 'frogspawn'), through],
  ['pink_petals wildflowers', `${FACING} flower_amount=1-4`, petals, through],
  ['leaf_litter', `${FACING} segment_amount=1-4`, (_, p) => litter(p), through],
  ['fire', 'age=0-15 east north south up west', (_, p) => fire(p), through],
  ['soul_fire', '', () => flames('soul_fire_0').floor, through],
  ['bamboo', 'age=0-1 leaves=none|small|large stage=0-1', (_, p) => bamboo(p)],
  ['azalea flowering_azalea', '', azalea],
  [
    'big_dripleaf',
    `${FACING} tilt=none|unstable|partial|full waterlogged`,
    (_, p) => dripleaf(p),
    { through: (p) => p.tilt === 'full' },
  ],
  ['big_dripleaf_stem', `${FACING} waterlogged`, (id, p) => turn(thin(id, 16), p.facing), through],
  ['small_dripleaf', `${FACING} half=lower|upper waterlogged`, (_, p) => smallDripleaf(p), through],
  ['spore_blossom', '', sporeBlossom, through],
  ['cactus', 'age=0-15', cactus],
  ['cocoa', `age=0-2 ${FACING}`, (_, p) => cocoa(p)],
  ['shelf_mushroom', `age=0-1 ${FACING}`, (_, p) => shelfMushroom(p)],
  ['chorus_plant', 'down east north south up west', (_, p) => chorus(p)],
  ['chorus_flower', 'age=0-5', (_, p) => chorusFlower(p)],
  [
    'pale_moss_carpet',
    'bottom=true|false east=none|low|tall north=none|low|tall south=none|low|tall west=none|low|tall',
    (_, p) => mossCarpet(p),
    { through: (p) => !on(p.bottom) },
  ],
  ['sea_pickle', 'pickles=1-4 waterlogged=true|false', (_, p) => pickles(p)],
  ['turtle_egg', 'eggs=1-4 hatch=0-2', (_, p) => eggs(p)],
  ['flower_pot', '', () => POT],
  [
    [
      ...FLOWERS,
      ...SAPLINGS,
      ...names(
        'mangrove_propagule fern red_mushroom brown_mushroom dead_bush cactus bamboo crimson_fungus warped_fungus crimson_roots warped_roots azalea_bush flowering_azalea_bush open_eyeblossom closed_eyeblossom',
      ),
    ].map((f) => `potted_${f}`),
    '',
    potted,
  ],
];
