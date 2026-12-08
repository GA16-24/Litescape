// Furniture, lights, workstations and everything else that stands on its own.

import {
  clear,
  colors,
  copper,
  FACING,
  FACING_UP,
  flat,
  full,
  on,
  plain,
  sided,
  through,
  WATER,
  woods,
} from './palette.js';
import { along, box, cube, inside, lay, mat, point, sheet, spin, turn } from './quads.js';

/** A lantern's glass, its cap and the ring or chain it hangs from. */
function lantern(t, p) {
  const y = on(p.hanging) ? 1 : 0;
  const body = [
    ...box([5, y, 5, 11, y + 7, 11], { side: [t, [0, 2, 6, 9]], end: [t, [0, 9, 6, 15]] }),
    ...box([6, y + 7, 6, 10, y + 9, 10], { side: [t, [1, 0, 5, 2]], u: [t, [1, 10, 5, 14]] }),
  ];
  const strip = (along, [y0, y1], uv) =>
    spin(sheet(along ? [6.5, 8, 9.5, 8] : [8, 6.5, 8, 9.5], [y0, y1], t, uv, flat), 'y', 45);
  const hold = y
    ? [...strip(true, [11, 15], [11, 1, 14, 5]), ...strip(false, [10, 16], [11, 6, 14, 12])]
    : [...strip(true, [9, 11], [11, 1, 14, 3]), ...strip(false, [9, 11], [11, 10, 14, 12])];
  return [...body, ...hold];
}

const chain = (t, p) =>
  along(
    spin(
      [...sheet([6.5, 8, 9.5, 8], [0, 16], t, [0, 0, 3, 16]), ...sheet([8, 6.5, 8, 9.5], [0, 16], t, [3, 0, 6, 16])],
      'y',
      45,
    ),
    p.axis,
  );

const endRod = (p) =>
  point(
    [
      ...box([6, 0, 6, 10, 1, 10], { end: ['end_rod', [2, 2, 6, 6]], side: ['end_rod', [2, 6, 6, 7]] }),
      ...box([7, 1, 7, 9, 16, 9], { side: ['end_rod', [0, 0, 2, 15]], u: ['end_rod', [2, 0, 4, 2]] }),
    ],
    p.facing,
  );

const ladder = (p) => turn(box([0, 0, 15.2, 16, 16, 15.2], { n: 'ladder', s: ['ladder', [16, 0, 0, 16]] }), p.facing);

/** A pot on four feet, with walls two pixels thick. */
const CAULDRON = [
  ...box([0, 3, 0, 16, 16, 16], { side: 'cauldron_side', d: 'cauldron_inner' }),
  ...box([2, 4, 2, 14, 4, 14], { u: 'cauldron_inner' }),
  ...[0, 1, 2, 3].flatMap((q) =>
    turn(
      [
        ...box([2, 4, 0, 14, 16, 2], { s: 'cauldron_side' }),
        ...box([0, 4, 0, 14, 16, 2], { u: 'cauldron_top' }),
        ...box([0, 0, 0, 4, 3, 2], {
          n: 'cauldron_side',
          s: 'cauldron_side',
          e: 'cauldron_side',
          w: 'cauldron_side',
          d: 'cauldron_bottom',
        }),
        ...box([0, 0, 2, 2, 3, 4], {
          s: 'cauldron_side',
          e: 'cauldron_side',
          w: 'cauldron_side',
          d: 'cauldron_bottom',
        }),
      ],
      q,
    ),
  ),
];
const FILLINGS = {
  water_cauldron: ['water_still', { tint: WATER }],
  powder_snow_cauldron: ['powder_snow'],
  lava_cauldron: ['lava_still', flat],
};
function cauldron(id, p) {
  const [t, look] = FILLINGS[id] ?? [];
  const y = 6 + 3 * (p.level ?? 3);
  return t ? [...CAULDRON, ...box([2, y, 2, 14, y, 14], { u: t }, look)] : CAULDRON;
}

const anvil = (id, p) =>
  turn(
    [
      ...box([2, 0, 2, 14, 4, 14], 'anvil'),
      ...box([4, 4, 3, 12, 5, 13], 'anvil'),
      ...box([6, 5, 4, 10, 10, 12], { side: 'anvil' }),
      ...box([3, 10, 0, 13, 16, 16], { side: 'anvil', d: 'anvil', u: `${id}_top` }),
    ],
    p.facing,
  );

/** Where candles stand, by how many: [x, z, height]. */
const CANDLES = [
  [[7, 7, 6]],
  [
    [5, 7, 5],
    [9, 6, 6],
  ],
  [
    [8, 6, 6],
    [5, 7, 5],
    [7, 9, 3],
  ],
  [
    [8, 5, 6],
    [5, 5, 5],
    [9, 8, 5],
    [6, 8, 3],
  ],
];
const candleAt = (t, x, z, h, y = 0) => [
  ...box([x, y, z, x + 2, y + h, z + 2], { side: [t, [0, 8, 2, 8 + h]], u: [t, [0, 6, 2, 8]], d: [t, [0, 14, 2, 16]] }),
  ...spin(
    [
      ...sheet([x + 0.5, z + 1, x + 1.5, z + 1], [y + h, y + h + 1], t, [0, 5, 1, 6], flat),
      ...sheet([x + 1, z + 0.5, x + 1, z + 1.5], [y + h, y + h + 1], t, [0, 5, 1, 6], flat),
    ],
    'y',
    45,
    [x + 1, 0, z + 1],
  ),
];
const candles = (id, p) =>
  CANDLES[p.candles - 1].flatMap(([x, z, h]) => candleAt(on(p.lit) ? `${id}_lit` : id, x, z, h));

const CAKE = { u: 'cake_top', d: 'cake_bottom', side: 'cake_side' };
const cake = (bites) => box([1 + 2 * bites, 0, 1, 15, 8, 15], bites > 0 ? { ...CAKE, w: 'cake_inner' } : CAKE);
const candleCake = (id, p) => [
  ...cake(0),
  ...candleAt(id.replace('_cake', '') + (on(p.lit) ? '_lit' : ''), 7, 7, 6, 8),
];

/** Where a brewing stand's bottles hang: the way each arm points, in degrees from east. */
const ARMS = [0, 225, 135];
function brewingStand(p) {
  const t = 'brewing_stand';
  const foot = (x, z) => box([x, 0, z, x + 6, 2, z + 6], `${t}_base`);
  const arms = ARMS.flatMap((a, k) => {
    // The picture's left half is an arm with a bottle, its right half an empty one.
    const end = on(p[`has_bottle_${k}`]) ? 0 : 16;
    return spin(box([8, 0, 8, 16, 16, 8], { s: [t, [8, 0, end, 16]], n: [t, [end, 0, 8, 16]] }), 'y', a);
  });
  return [
    ...box([7, 0, 7, 9, 14, 9], { side: [t, [7, 2, 9, 16]], u: [t, [7, 7, 9, 9]], d: [t, [7, 7, 9, 9]] }, flat),
    ...foot(9, 5),
    ...foot(1, 1),
    ...foot(1, 9),
    ...arms,
  ];
}

const beacon = () => [
  ...cube('glass'),
  ...box([2, 0.1, 2, 14, 3, 14], 'obsidian'),
  ...box([3, 3, 3, 13, 14, 13], 'beacon'),
];

const endFrame = (p) =>
  turn(
    [
      ...box([0, 0, 0, 16, 13, 16], {
        side: 'end_portal_frame_side',
        u: ['end_portal_frame_top', undefined, 2],
        d: 'end_stone',
      }),
      ...(on(p.eye)
        ? box([4, 13, 4, 12, 16, 12], {
            side: ['end_portal_frame_eye', [4, 0, 12, 3]],
            u: ['end_portal_frame_eye', [4, 4, 12, 12]],
          })
        : []),
    ],
    p.facing,
  );

/** A desk on a post, sloped toward whoever stands in front. */
function lectern(p) {
  return turn(
    [
      ...box([0, 0, 0, 16, 2, 16], {
        u: ['lectern_base', [0, 0, 16, 16], 2],
        d: 'oak_planks',
        side: ['lectern_base', [0, 14, 16, 16]],
        s: ['lectern_base', [0, 6, 16, 8]],
        w: ['lectern_base', [0, 6, 16, 8]],
        e: ['lectern_base', [0, 6, 16, 8]],
      }),
      ...box([4, 2, 4, 12, 15, 12], {
        n: ['lectern_front', [0, 0, 8, 13]],
        s: ['lectern_front', [8, 3, 16, 16]],
        w: ['lectern_sides', [2, 8, 15, 16], 1],
        e: ['lectern_sides', [2, 8, 15, 16], 3],
      }),
      ...spin(
        box([0, 12, 3, 16, 16, 16], {
          u: ['lectern_top', [0, 1, 16, 14], 2],
          d: 'oak_planks',
          n: ['lectern_sides', [0, 0, 16, 4]],
          s: ['lectern_sides', [0, 4, 16, 8]],
          side: ['lectern_sides', [0, 4, 13, 8]],
        }),
        'x',
        -22.5,
        [8, 8, 8],
      ),
    ],
    p.facing,
  );
}

/** A wheel held between two pivots on legs; laid on its back it hangs from a wall. */
function grindstone(p) {
  const quads = [
    ...box([4, 4, 2, 12, 16, 14], {
      n: ['grindstone_round', [0, 0, 8, 12]],
      s: ['grindstone_round', [0, 0, 8, 12]],
      end: ['grindstone_round', [0, 0, 8, 12]],
      w: ['grindstone_side', [0, 0, 12, 12]],
      e: ['grindstone_side', [0, 0, 12, 12]],
    }),
    ...[2, 12].flatMap((x) => [
      ...box([x, 7, 5, x + 2, 13, 11], {
        w: ['grindstone_pivot', [0, 0, 6, 6]],
        e: ['grindstone_pivot', [0, 0, 6, 6]],
        n: ['grindstone_pivot', [6, 0, 8, 6]],
        s: ['grindstone_pivot', [6, 0, 8, 6]],
        end: ['grindstone_pivot', [8, 0, 10, 6]],
      }),
      ...box([x, 0, 6, x + 2, 7, 10], { side: 'dark_oak_log', d: 'dark_oak_log' }),
    ]),
  ];
  return turn(p.face === 'floor' ? quads : p.face === 'wall' ? lay(quads) : lay(lay(quads)), p.facing);
}

const stonecutter = (p) =>
  turn(
    [
      ...box([0, 0, 0, 16, 9, 16], { side: 'stonecutter_side', u: 'stonecutter_top', d: 'stonecutter_bottom' }),
      ...box([1, 9, 8, 15, 16, 8], { n: ['stonecutter_saw', [1, 9, 15, 16]], s: ['stonecutter_saw', [15, 9, 1, 16]] }),
    ],
    p.facing,
  );

function composter(p) {
  const walls = [0, 1, 2, 3].flatMap((q) =>
    turn(
      [...box([0, 0, 0, 14, 16, 2], { u: 'composter_top' }), ...box([2, 2, 0, 14, 16, 2], { s: 'composter_side' })],
      q,
    ),
  );
  const y = Math.min(15, 1 + 2 * p.level);
  const filling = +p.level
    ? box([2, y, 2, 14, y, 14], { u: p.level === '8' ? 'composter_ready' : 'composter_compost' })
    : [];
  return [
    ...cube({ side: 'composter_side', d: 'composter_bottom' }),
    ...box([2, 2, 2, 14, 2, 14], { u: 'composter_bottom' }),
    ...walls,
    ...filling,
  ];
}

/** Two logs on two logs, over a bed of ash. The fire lights the faces that look into it. */
function campfire(id, p) {
  const log = 'campfire_log';
  const soul = id === 'campfire' ? '' : 'soul_';
  const hot = on(p.lit) ? `${soul}campfire_log_lit` : log;
  const bark = (t, turns = 0) => [t, [0, 0, 16, 4], turns];
  const cut = [log, [0, 4, 4, 8]];
  const low = (x, inner) =>
    box([x, 0, 0, x + 4, 4, 16], {
      u: bark(log, 1),
      d: bark(log, 1),
      n: cut,
      s: cut,
      w: bark(log),
      e: bark(log),
      [inner]: bark(hot),
    });
  const high = (z) =>
    box([0, 3, z, 16, 7, z + 4], { u: bark(log), d: bark(hot), n: bark(hot), s: bark(hot), w: cut, e: cut });
  const ash = box([5, 0, 0, 11, 1, 16], {
    u: [hot, [0, 8, 16, 14], 1],
    d: [log, [0, 8, 16, 14], 1],
    n: [log, [0, 15, 6, 16]],
    s: [log, [10, 15, 16, 16]],
  });
  const t = `${soul}campfire_fire`;
  const fire = [
    [0.8, 0.8, 15.2, 15.2],
    [0.8, 15.2, 15.2, 0.8],
  ].flatMap((at) => sheet(at, [1, 17], t, [0, 0, 16, 16], flat));
  return turn([...low(1, 'e'), ...low(11, 'w'), ...high(1), ...high(11), ...ash, ...(on(p.lit) ? fire : [])], p.facing);
}

const scaffolding = (p) => {
  const bar = (y) =>
    [0, 1, 2, 3].flatMap((q) =>
      turn(
        box([2, y, 0, 14, y + 2, 2], {
          n: ['scaffolding_side', [2, 0, 14, 2]],
          s: ['scaffolding_side', [2, 2, 14, 4]],
          d: 'scaffolding_bottom',
        }),
        q,
      ),
    );
  return [
    ...box([0, 16, 0, 16, 16, 16], { u: 'scaffolding_top' }),
    ...box([0, 15.99, 0, 16, 15.99, 16], { d: ['scaffolding_top', [0, 16, 16, 0]] }),
    ...[
      [0, 0],
      [14, 0],
      [0, 14],
      [14, 14],
    ].flatMap(([x, z]) => box([x, 0, z, x + 2, 16, z + 2], { side: 'scaffolding_side', d: 'scaffolding_bottom' })),
    ...bar(14),
    ...(on(p.bottom) ? [...bar(0), ...mat(2, 'scaffolding_top')] : []),
  ];
};

/** The egg's eight layers: [how far in from the sides, bottom, top]. */
const EGG = [
  [3, 0, 1],
  [2, 1, 3],
  [1, 3, 8],
  [2, 8, 11],
  [3, 11, 13],
  [4, 13, 14],
  [5, 14, 15],
  [6, 15, 16],
];
const dragonEgg = () => EGG.flatMap(([k, y0, y1]) => box([k, y0, k, 16 - k, y1, 16 - k], 'dragon_egg'));

/** A sculk sensor's base and the four tendrils on it. */
function sensor(id, p) {
  const t = `sculk_sensor_tendril_${p.sculk_sensor_phase === 'inactive' ? 'inactive' : 'active'}`;
  const tendril = (x, z, a) => spin(sheet([x - 4, z, x + 4, z], [8, 16], t, [4, 8, 12, 16], flat), 'y', a, [x, 8, z]);
  const tendrils = [
    [3, 3, 45],
    [13, 3, -45],
    [3, 13, -45],
    [13, 13, 45],
  ].flatMap((c) => tendril(...c));
  if (id === 'sculk_sensor') return [...box([0, 0, 0, 16, 8, 16], sided(id, `${id}_bottom`)), ...tendrils];
  return turn(
    [
      ...box([0, 0, 0, 16, 8, 16], {
        u: `${id}_top`,
        d: 'sculk_sensor_bottom',
        n: 'sculk_sensor_side',
        side: 'sculk_sensor_side',
        s: `${id}_input_side`,
      }),
      ...tendrils,
      ...spin(
        [
          ...sheet([0, 8, 16, 8], [8, 20], `${id}_amethyst`, [0, 4, 16, 16], flat),
          ...sheet([8, 0, 8, 16], [8, 20], `${id}_amethyst`, [0, 4, 16, 16], flat),
        ],
        'y',
        45,
      ),
    ],
    p.facing,
  );
}

function shrieker(p) {
  const ring = box([1, 8, 1, 15, 15, 15], {
    side: ['sculk_shrieker_side', [1, 1, 15, 8]],
    u: ['sculk_shrieker_top', [1, 1, 15, 15]],
  });
  const mouth = `sculk_shrieker_${on(p.can_summon) ? 'can_summon_' : ''}inner_top`;
  return [
    ...box([0, 0, 0, 16, 8, 16], { side: 'sculk_shrieker_side', end: 'sculk_shrieker_bottom' }),
    ...ring,
    ...inside(box([1, 8, 1, 15, 15, 15], { side: ['sculk_shrieker_side', [1, 1, 15, 8]] })),
    ...box([1, 14.9, 1, 15, 14.9, 15], { u: [mouth, [1, 1, 15, 15]] }),
  ];
}

const trialSpawner = (id, p) => {
  const s = p.trial_spawner_state;
  const ominous = on(p.ominous) ? '_ominous' : '';
  const awake = s !== 'inactive' && s !== 'cooldown';
  const top = s === 'ejecting_reward' ? 'ejecting_reward' : awake ? 'active' : 'inactive';
  const quads = cube({
    side: `${id}_side_${awake ? 'active' : 'inactive'}${ominous}`,
    u: `${id}_top_${top}${ominous}`,
    d: `${id}_bottom`,
  });
  return [...quads, ...inside(quads)];
};

const vault = (id, p) => {
  const s = p.vault_state;
  const ominous = on(p.ominous) ? '_ominous' : '';
  const open = s === 'unlocking' || s === 'ejecting';
  const quads = cube({
    n: `${id}_front_${s === 'inactive' ? 'off' : open ? 'ejecting' : 'on'}${ominous}`,
    side: `${id}_side_${s === 'inactive' ? 'off' : 'on'}${ominous}`,
    u: `${id}_top${s === 'ejecting' ? '_ejecting' : ''}${ominous}`,
    d: `${id}_bottom${ominous}`,
  });
  return turn([...quads, ...inside(quads)], p.facing);
};

const heart = (id, p) => {
  const s = p.creaking_heart_state === 'uprooted' ? '' : `_${p.creaking_heart_state}`;
  return along(cube({ side: `${id}${s}`, end: `${id}_top${s}` }), p.axis);
};

const bulb = (id, p) => cube(`${plain(id)}${on(p.lit) ? '_lit' : ''}${on(p.powered) ? '_powered' : ''}`);

const heavyCore = (id) =>
  box([4, 0, 4, 12, 8, 12], { side: [id, [0, 8, 8, 16]], u: [id, [0, 0, 8, 8]], d: [id, [8, 0, 16, 8]] });

function snifferEgg(id, p) {
  const t = (side, w, h) => [`${id}_${['not', 'slightly', 'very'][p.hatch]}_cracked_${side}`, [0, 0, w, h]];
  return box([1, 0, 2, 15, 16, 14], {
    n: t('north', 14, 16),
    s: t('south', 14, 16),
    e: t('east', 12, 16),
    w: t('west', 12, 16),
    u: t('top', 14, 12),
    d: t('bottom', 14, 12),
  });
}

function driedGhast(id, p) {
  const t = (side) => [`${id}_hydration_${p.hydration}_${side}`, [0, 0, 10, 10]];
  return turn(
    box([3, 0, 3, 13, 10, 13], {
      n: t('north'),
      s: t('south'),
      e: t('east'),
      w: t('west'),
      u: t('top'),
      d: t('bottom'),
    }),
    p.facing,
  );
}

/** A copper golem made of plain copper, sitting lower down than it stands. */
function statue(id, p) {
  const metal = plain(id)
    .replace('_golem_statue', '')
    .replace(/^copper$/, 'copper_block');
  const y = p.copper_golem_pose === 'sitting' ? -3 : 0;
  const boxes = [
    [5, 0, 6, 7, 5 + y, 10],
    [9, 0, 6, 11, 5 + y, 10],
    [4, 5 + y, 5, 12, 9 + y, 11],
    [2, 4 + y, 6, 4, 9 + y, 10],
    [12, 4 + y, 6, 14, 9 + y, 10],
    [4, 9 + y, 4, 12, 14 + y, 12],
    [7, 14 + y, 7, 9, 16 + y, 9],
  ];
  return turn(
    boxes.flatMap((b) => box(b, metal)),
    p.facing,
  );
}

/** A cupboard's front: a back board between a deeper top and bottom ledge. Its picture is twice the usual size. */
function shelf(id, p) {
  const uv = (x, y, w, h) => [id, [x / 2, y / 2, (x + w) / 2, (y + h) / 2]];
  return turn(
    [
      ...box([0, 12, 11, 16, 16, 16], {
        n: uv(0, 0, 16, 4),
        u: uv(0, 27, 16, 5),
        d: uv(0, 27, 16, 5),
        w: uv(16, 0, 5, 4),
        e: uv(16, 0, 5, 4),
      }),
      ...box([0, 0, 11, 16, 4, 16], {
        n: uv(0, 12, 16, 4),
        u: uv(0, 27, 16, 5),
        d: uv(0, 27, 16, 5),
        w: uv(16, 12, 5, 4),
        e: uv(16, 12, 5, 4),
      }),
      ...box([0, 4, 13, 16, 12, 16], { n: uv(0, 4, 16, 8), w: uv(16, 4, 3, 8), e: uv(16, 4, 3, 8) }),
      ...box([0, 0, 16, 16, 16, 16], { s: uv(16, 0, 16, 16) }),
    ],
    p.facing,
  );
}

const portal = (p) =>
  turn(box([0, 0, 6, 16, 16, 10], { n: 'nether_portal', s: 'nether_portal' }, flat), p.axis === 'z' ? 1 : 0);

/** An item frame facing north, `gap` pixels from the block's edges: a bar turned to all four sides, and the back they hold. */
const frame = (back, gap) => [
  ...[0, 90, 180, 270].flatMap((a) =>
    spin(
      // The next bar covers its east end.
      box([gap, 15 - gap, 15, 15 - gap, 16 - gap, 16], { e: null, side: 'birch_planks', end: 'birch_planks' }),
      'z',
      a,
    ),
  ),
  ...box([gap + 1, gap + 1, 15.5, 15 - gap, 15 - gap, 16], { n: back, s: back }),
];

/** Item frames, which are entities. The ones that hold a map cover the whole block. */
export const FRAMES = Object.fromEntries(
  ['item_frame', 'glow_item_frame'].flatMap((id) => [
    [id, frame(id, 2)],
    [`${id}_map`, frame(id, 0)],
  ]),
);

export const DECOR = [
  [['lantern', 'soul_lantern', ...copper('%copper_lantern')], 'hanging waterlogged', (id, p) => lantern(plain(id), p)],
  [['iron_chain', ...copper('%copper_chain')], 'axis=y|x|z waterlogged', (id, p) => chain(plain(id), p)],
  ['end_rod', FACING_UP, (_, p) => endRod(p)],
  ['ladder', `${FACING} waterlogged`, (_, p) => ladder(p)],
  ['cauldron lava_cauldron', '', cauldron],
  ['water_cauldron powder_snow_cauldron', 'level=1-3', cauldron],
  ['anvil chipped_anvil damaged_anvil', FACING, anvil],
  [['candle', ...colors('%_candle')], 'candles=1-4 lit waterlogged', candles],
  [['candle_cake', ...colors('%_candle_cake')], 'lit', candleCake],
  ['cake', 'bites=0-6', (_, p) => cake(+p.bites)],
  ['brewing_stand', 'has_bottle_0 has_bottle_1 has_bottle_2', (_, p) => brewingStand(p)],
  ['enchanting_table', '', (id) => box([0, 0, 0, 16, 12, 16], sided(id, `${id}_bottom`))],
  ['beacon', '', beacon],
  ['end_portal_frame', `eye ${FACING}`, (_, p) => endFrame(p)],
  ['lectern', `${FACING} has_book powered`, (_, p) => lectern(p)],
  ['grindstone', `face=wall|floor|ceiling ${FACING}`, (_, p) => grindstone(p)],
  ['stonecutter', FACING, (_, p) => stonecutter(p)],
  ['composter', 'level=0-8', (_, p) => composter(p)],
  ['campfire soul_campfire', `${FACING} lit=true|false signal_fire waterlogged`, campfire],
  ['scaffolding', 'bottom distance=7|0|1|2|3|4|5|6 waterlogged', (_, p) => scaffolding(p)],
  ['dragon_egg', '', dragonEgg],
  ['sculk_sensor', 'power=0-15 sculk_sensor_phase=inactive|active|cooldown waterlogged', sensor],
  ['calibrated_sculk_sensor', `${FACING} power=0-15 sculk_sensor_phase=inactive|active|cooldown waterlogged`, sensor],
  ['sculk_shrieker', 'can_summon shrieking waterlogged', (_, p) => shrieker(p)],
  [
    'sculk_catalyst',
    'bloom',
    (id, p) => {
      const b = on(p.bloom) ? '_bloom' : '';
      return cube({ side: `${id}_side${b}`, u: `${id}_top${b}`, d: `${id}_bottom` });
    },
    full,
  ],
  [
    'trial_spawner',
    'ominous trial_spawner_state=inactive|waiting_for_players|active|waiting_for_reward_ejection|ejecting_reward|cooldown',
    trialSpawner,
  ],
  ['vault', `${FACING} ominous vault_state=inactive|active|unlocking|ejecting`, vault],
  ['creaking_heart', 'axis=y|x|z creaking_heart_state=uprooted|dormant|awake natural', heart, full],
  [copper('%copper_bulb'), 'lit powered', bulb, full],
  ['heavy_core', 'waterlogged', heavyCore],
  ['sniffer_egg', 'hatch=0-2', snifferEgg],
  ['dried_ghast', `${FACING} hydration=0-3 waterlogged`, driedGhast],
  [copper('%copper_golem_statue'), `copper_golem_pose=standing|sitting|running|star ${FACING} waterlogged`, statue],
  [woods('%_shelf'), `${FACING} powered side_chain=unconnected|right|center|left waterlogged`, shelf],
  ['nether_portal', 'axis=x|z', (_, p) => portal(p), through],
  ['frosted_ice', 'age=0-3', (id, p) => cube(`${id}_${p.age}`), clear],
  ['jukebox', 'has_record', () => cube({ side: 'jukebox_side', d: 'jukebox_side', u: 'jukebox_top' }), full],
  [
    'respawn_anchor',
    'charges=0-4',
    (id, p) =>
      cube({ side: `${id}_side${p.charges}`, u: `${id}_top${p.charges === '0' ? '_off' : ''}`, d: `${id}_bottom` }),
    full,
  ],
  ['potent_sulfur', 'potent_sulfur_state=dry|wet|dormant|erupting|continuous', cube, full],
  ['structure_block', 'mode=load|save|corner|data', (id, p) => cube(`${id}_${p.mode}`), full],
  ['test_block', 'mode=start|log|fail|accept', (id, p) => cube(`${id}_${p.mode}`), full],
  // A starry surface in the game; dark stone stands in for it.
  ['end_portal', '', () => box([0, 6, 0, 16, 12, 16], { end: 'obsidian' }), through],
  ['end_gateway', '', () => cube('obsidian'), through],
  // Nothing to see.
  ['barrier', 'waterlogged', () => []],
  ['light', 'level=15|0|1|2|3|4|5|6|7|8|9|10|11|12|13|14 waterlogged', () => [], through],
  ['structure_void', '', () => [], through],
  ['water lava', 'level=0-15', () => [], through],
  ['bubble_column', 'drag=true|false', () => [], through],
];
