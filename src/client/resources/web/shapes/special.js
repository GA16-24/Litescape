// Blocks with a picture laid out for a model of their own: chests, beds, signs, banners, heads, bells, pots, shulker boxes.

import { colors, copper, DYES, FACING, FACING_UP, flat, on, plain, through, woods } from './palette.js';
import { box, part, point, scale, sheet, shift, spin, turn } from './quads.js';

const ROTATION = 'rotation=8|0|1|2|3|4|5|6|7|9|10|11|12|13|14|15';
const ORIGIN = [0, 0, 0];

/** The way a block faces, in degrees clockwise from south, like the sixteen ways a sign or banner can stand. */
const DEGREES = { south: 0, west: 90, north: 180, east: 270 };
/** A shape made facing south around the origin, turned and put in the middle of the block. */
const stand = (quads, angle) => shift(spin(quads, 'y', -angle, ORIGIN), 8, 0, 8);
const degrees = (p) => (p.facing ? DEGREES[p.facing] : p.rotation * 22.5);
/** A shape made facing south in the block, turned. */
const south = (quads, facing) => stand(shift(quads, -8, 0, -8), DEGREES[facing]);

const CHEST_SHEETS = { trapped_chest: 'trapped', ender_chest: 'ender' };
function chest(id, p) {
  const metal = /^(exposed_|weathered_|oxidized_)?copper_chest$/.exec(plain(id));
  const name = metal ? `copper${metal[1] ? `_${metal[1].slice(0, -1)}` : ''}` : (CHEST_SHEETS[id] ?? 'normal');
  const double = p.type === 'left' || p.type === 'right';
  const t = [`entity/chest/${name}${double ? `_${p.type}` : ''}`, 64, 64];
  // Half of a double chest reaches the edge of the block, with half the lock on it.
  const x = p.type === 'left' ? 0 : 1;
  const w = double ? 15 : 14;
  const lock = p.type === 'left' ? 0 : p.type === 'right' ? 15 : 7;
  return south(
    [
      ...part([x, 9, 1], [w, 5, 14], [0, 0], t),
      ...part([lock, 7, 15], [double ? 1 : 2, 4, 1], [0, 0], t),
      ...part([x, 0, 1], [w, 9, 14], [0, 19], t),
    ],
    p.facing,
  );
}

/** A mattress on legs, with its head toward where it faces. */
function bed(id, p) {
  const head = p.part === 'head';
  const t = (side) => `${id}_${p.part}_${side}`;
  const ends = head ? { n: 'bed_head_north' } : { s: t('south') };
  const mattress = box([0, 3, 0, 16, 9, 16], { ...ends, w: t('west'), e: t('east'), u: t('up'), d: 'bed_down' });
  const z = head ? 0 : 13;
  const end = head ? 'bed_head_north' : t('south');
  const legs = [0, 13].flatMap((x) =>
    box([x, 0, z, x + 3, 3, z + 3], { w: t('west'), e: t('east'), n: end, s: end, d: 'bed_down' }),
  );
  return turn([...mattress, ...legs], p.facing);
}

/** A straw mattress, with a bolster under the head. */
function strawBed(p) {
  const t = ['straw_bed', 64, 64];
  const quads =
    p.part === 'head'
      ? [...part([0, -5, 8], [16, 5, 8], [0, 0], t), ...part([0, -4, 0], [16, 4, 8], [0, 13], t)]
      : part([0, -4, 0], [16, 4, 16], [0, 25], t);
  return turn(spin(quads, 'x', 180, [8, 0, 8]), p.facing);
}

/** A part of a sign's picture, 32 pixels square. */
const at = (t, x, y, w, h) => [t, [x / 2, y / 2, (x + w) / 2, (y + h) / 2]];

function sign(id, p) {
  const t = id.replace('_wall_sign', '_sign');
  const wall = id.endsWith('_wall_sign');
  // Two thirds of the size its picture would make it: 24 by 12 by 2.
  const board = box([-12, 14, -1, 12, 26, 1], {
    s: at(t, 0, 2, 24, 12),
    u: at(t, 0, 0, 24, 2),
    e: at(t, 24, 2, 2, 12),
    n: at(t, 0, 16, 24, 12),
    w: at(t, 24, 16, 2, 12),
    d: at(t, 0, 28, 24, 2),
  });
  const post = box([-1, 0, -1, 1, 14, 1], {
    s: at(t, 28, 0, 2, 14),
    e: at(t, 30, 0, 2, 14),
    n: at(t, 28, 16, 2, 14),
    w: at(t, 30, 16, 2, 14),
    d: at(t, 28, 30, 2, 2),
  });
  const quads = wall ? shift(board, 0, -7.5, -10.5) : [...board, ...post];
  return stand(scale(quads, 2 / 3), degrees(p));
}

function hangingSign(id, p) {
  const t = id.replace('_wall_hanging', '_hanging');
  const wall = id.endsWith('_wall_hanging_sign');
  const board = box([-7, 0, -1, 7, 10, 1], {
    u: at(t, 2, 14, 14, 2),
    w: at(t, 0, 16, 2, 10),
    s: at(t, 2, 16, 14, 10),
    e: at(t, 16, 16, 2, 10),
    n: at(t, 18, 16, 14, 10),
    d: at(t, 2, 26, 14, 2),
  });
  const beam = box([-8, 14, -2, 8, 16, 2], {
    u: at(t, 0, 0, 16, 4),
    s: at(t, 0, 4, 16, 2),
    e: at(t, 16, 4, 4, 2),
    n: at(t, 0, 7, 16, 2),
    w: at(t, 16, 7, 4, 2),
    d: at(t, 0, 9, 16, 4),
  });
  const chains = on(p.attached)
    ? sheet([-6, 0, 6, 0], [10, 16], ...at(t, 20, 0, 12, 6), flat)
    : [-5, 5].flatMap((x) =>
        [45, -45].flatMap((a, k) =>
          spin(sheet([x - 1.5, 0, x + 1.5, 0], [10, 16], ...at(t, k ? 28 : 22, 7, 3, 6), flat), 'y', a, [x, 0, 0]),
        ),
      );
  return stand([...board, ...chains, ...(wall ? beam : [])], degrees(p));
}

/** Where a sign's text goes: the corners of its front's and back's rectangles, then their width and a line's height. */
function signText(id, p) {
  const hanging = id.endsWith('hanging_sign');
  const [half, line] = hanging ? [30, 9] : [45, 10];
  const k = (hanging ? 0.9 : 2 / 3) / 4;
  const [y, z] = hanging ? [4.88, 1.168] : [13.333, 0.747];
  const [dy, dz] = /_wall_sign$/.test(id) ? [-5, -7] : [0, 0];
  const corners = [
    [-half, 2],
    [-half, -2],
    [half, -2],
    [half, 2],
  ];
  const face = (turned) =>
    corners.map(([x, rows]) => {
      const s = turned ? -1 : 1;
      return [x * k * s, y + rows * line * k + dy, z * s + dz, 0, 0];
    });
  const quads = stand([{ v: face(false) }, { v: face(true) }], degrees(p));
  const out = quads.flatMap((q) =>
    q.v.flatMap((c) => c.slice(0, 3).map((n) => Math.round((n / 16) * 10000) / 10000 + 0)),
  );
  return { sign: [...out, 2 * half, line] };
}

/** Made upside down and back to front, like a mob, and two thirds of the size its picture would make it. */
function banner(id, p) {
  const wall = id.endsWith('_wall_banner');
  const frame = ['entity/banner/banner_base', 64, 64];
  const tint = DYES[id.replace(/_(wall_)?banner$/, '')];
  const y = wall ? -20.5 : -44;
  const z = wall ? 10.5 : 0;
  const bar = part([-10, y, z - 1], [20, 2, 2], [0, 42], frame);
  const pole = wall ? [] : part([-1, -42, -1], [2, 42, 2], [44, 0], frame);
  const cloth = part([-10, y, z - 2], [20, 40, 1], [0, 0], ['entity/banner/base', 64, 64]).map((q) => ({ ...q, tint }));
  return stand(spin(scale([...bar, ...pole, ...cloth], 2 / 3), 'x', 180, ORIGIN), degrees(p));
}

/** Heads, by the mob: [picture, its width and height, whether a second layer lies over the first]. */
const HEADS = {
  skeleton_skull: ['skeleton/skeleton', 64, 32],
  wither_skeleton_skull: ['skeleton/wither_skeleton', 64, 32],
  zombie_head: ['zombie/zombie', 64, 64, true],
  creeper_head: ['creeper/creeper', 64, 32],
  dragon_head: ['enderdragon/dragon', 256, 256],
  piglin_head: ['piglin/piglin', 64, 64],
  player_head: ['player/wide/steve', 64, 64, true],
};
/** What a head is made of: boxes of x, y, z, width, height, depth, then where their faces start in the picture. */
const CUBE = [[-4, -8, -4, 8, 8, 8, 0, 0]];
const PIGLIN = [
  [-5, -8, -4, 10, 8, 8, 0, 0],
  [-2, -4, -5, 4, 4, 1, 31, 1],
  [2, -2, -5, 1, 2, 1, 2, 4],
  [-3, -2, -5, 1, 2, 1, 2, 0],
];
const DRAGON = [
  [-6, -1, -24, 12, 5, 16, 176, 44],
  [-8, -8, -10, 16, 16, 16, 112, 30],
  [-5, -12, -4, 2, 4, 6, 0, 0],
  [3, -12, -4, 2, 4, 6, 0, 0],
  [-5, -3, -22, 2, 2, 4, 112, 0],
  [3, -3, -22, 2, 2, 4, 112, 0],
  [-6, 4, -24, 12, 4, 16, 176, 65],
];
function headOf(kind) {
  const [picture, w, h, layered] = HEADS[kind];
  const t = [`entity/${picture}`, w, h];
  const made = (boxes) => boxes.flatMap((b) => part(b.slice(0, 3), b.slice(3, 6), b.slice(6), t));
  if (kind === 'dragon_head') return shift(scale(made(DRAGON), 0.75), 0, -6, 0);
  if (kind === 'piglin_head') {
    const ear = (side, b) => shift(spin(made([b]), 'z', -30 * side, ORIGIN), 4.5 * side, -6, 0);
    return [...made(PIGLIN), ...ear(1, [0, 0, -2, 1, 5, 4, 51, 6]), ...ear(-1, [-1, 0, -2, 1, 5, 4, 39, 6])];
  }
  return layered ? [...made(CUBE), ...part([-4, -8, -4], [8, 8, 8], [32, 0], t, 0.25)] : made(CUBE);
}
function head(id, p) {
  const quads = spin(headOf(id.replace('_wall_', '_')), 'z', 180, ORIGIN);
  if (!p.facing) return stand(quads, p.rotation * 22.5);
  // It's made facing north, so it's turned halfway round.
  return stand(shift(quads, 0, 4, 4), DEGREES[p.facing] + 180);
}

/** What a bell hangs from, made facing north. */
const FRAME = {
  floor: [
    ...[0, 14].flatMap((x) => box([x, 0, 6, x + 2, 16, 10], 'stone')),
    ...box([2, 13, 7, 14, 15, 9], { n: 'dark_oak_planks', s: 'dark_oak_planks', end: 'dark_oak_planks' }),
  ],
  ceiling: box([7, 13, 7, 9, 16, 9], 'dark_oak_planks'),
  single_wall: box([7, 13, 0, 9, 15, 13], 'dark_oak_planks'),
  double_wall: box([7, 13, 0, 9, 15, 16], 'dark_oak_planks'),
};

const BELL = ['entity/bell/bell_body', 32, 32];
const bell = (p) => [
  ...turn(FRAME[p.attachment], p.facing),
  ...part([5, 6, 5], [6, 7, 6], [0, 0], BELL),
  ...part([4, 4, 4], [8, 2, 8], [0, 13], BELL),
];

function shulkerBox(id, p) {
  const color = id.replace(/_?shulker_box$/, '');
  const t = [`entity/shulker/shulker${color && `_${color}`}`, 64, 64];
  const closed = [...part([-8, -8, -8], [16, 12, 16], [0, 0], t), ...part([-8, 0, -8], [16, 8, 16], [0, 28], t)];
  const up = shift(spin(closed, 'x', 180, ORIGIN), 8, 8, 8);
  // On a wall its picture is the other way round.
  return point(p.facing === 'up' || p.facing === 'down' ? up : turn(up, 'south'), p.facing);
}

/** A pot: four sides that show sherds, a neck and a rim. */
const POT = ['entity/decorated_pot/decorated_pot_base', 32, 32];
function pot(p) {
  const side = ['entity/decorated_pot/decorated_pot_side', [1, 0, 15, 16]];
  // In the order the pot's data lists its sherds: back, left, right, front.
  const sides = ['n', 'w', 'e', 's'].flatMap((f) => box([1, 0, 1, 15, 16, 15], { [f]: side }));
  const body = [
    ...spin(
      [...part([4, 17, 4], [8, 3, 8], [0, 0], POT, -0.1), ...part([5, 20, 5], [6, 1, 6], [0, 5], POT, 0.2)],
      'x',
      180,
      [8, 18.5, 8],
    ),
    // The top and bottom are flat, each with an up and a down face and no sides.
    ...[0, 16].flatMap((y) => part([1, y, 1], [14, 0, 14], [-14, 13], POT).slice(0, 2)),
  ];
  return turn([...body, ...sides], p.facing);
}

export const SPECIAL = [
  [['chest', 'trapped_chest', ...copper('%copper_chest')], `${FACING} type=single|left|right waterlogged`, chest],
  ['ender_chest', `${FACING} waterlogged`, chest],
  [colors('%_bed'), `${FACING} occupied part=foot|head`, bed],
  ['straw_bed', `${FACING} occupied part=foot|head`, (_, p) => strawBed(p)],
  [woods('%_sign'), `${ROTATION} waterlogged`, sign, { ...through, extra: signText }],
  [woods('%_wall_sign'), `${FACING} waterlogged`, sign, { ...through, extra: signText }],
  [woods('%_hanging_sign'), `attached ${ROTATION} waterlogged`, hangingSign, { ...through, extra: signText }],
  [woods('%_wall_hanging_sign'), `${FACING} waterlogged`, hangingSign, { extra: signText }],
  [colors('%_banner'), ROTATION, banner, { ...through, extra: () => ({ parts: [[12, 6]] }) }],
  [colors('%_wall_banner'), FACING, banner, { ...through, extra: () => ({ parts: [[6, 6]] }) }],
  [Object.keys(HEADS), 'powered rotation=0-15', head],
  [Object.keys(HEADS).map((h) => h.replace(/_(skull|head)$/, '_wall_$1')), `${FACING} powered`, head],
  ['bell', `attachment=floor|ceiling|single_wall|double_wall ${FACING} powered`, (_, p) => bell(p)],
  ['conduit', 'waterlogged=true|false', () => part([5, 5, 5], [6, 6, 6], [0, 0], ['entity/conduit/base', 32, 16])],
  [['shulker_box', ...colors('%_shulker_box')], FACING_UP, shulkerBox],
  [
    'decorated_pot',
    `cracked ${FACING} waterlogged`,
    (_, p) => pot(p),
    { extra: () => ({ parts: [0, 1, 2, 3].map((k) => [16 + k, 1]) }) },
  ],
];
