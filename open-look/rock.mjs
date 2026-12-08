// Stone, brick, ore and everything dug out of a wall.
import { mix, noise, Tile } from './paint.mjs';
import { bricks, cobbles, crack, grains, moss, mottle, powder, slab, stone, strokes } from './surfaces.mjs';

const MOSS = '667a3c';

/** Cuts a pattern of # into a face: a groove, dark inside and lit along its lower right. */
export function carve(t, rows, x0 = 0, y0 = 0, { dark = -2.6, lit = 1.4 } = {}) {
  const on = (x, y) => rows[y]?.[x] === '#';
  rows.forEach((row, y) => {
    [...row].forEach((_, x) => {
      if (on(x, y)) t.lift(x0 + x, y0 + y, dark);
      else if (on(x - 1, y) || on(x, y - 1) || on(x - 1, y - 1)) t.lift(x0 + x, y0 + y, lit);
    });
  });
  return t;
}
/** A pattern from its top-left quarter, mirrored both ways. */
export const rosette = (quarter) => {
  const top = quarter.map((r) => r + [...r].reverse().join(''));
  return [...top, ...top.toReversed()];
};

const CARVINGS = {
  rings: rosette(['........', '.#######', '.#......', '.#.#####', '.#.#....', '.#.#.###', '.#.#.#..', '.#.#.#.#']),
  sun: rosette(['........', '.######.', '.#......', '.#.#..##', '.#..##..', '.#..#..#', '.#.#..##', '...#.###']),
  diamond: rosette(['........', '.###...#', '.#....#.', '.#...#..', '....#..#', '...#..##', '..#..###', '.#..####']),
  star: rosette(['#......#', '.#.....#', '..#...#.', '...#..#.', '....##..', '....#...', '..##....', '##......']),
  waves: [
    '................',
    '..###....###....',
    '.#...#..#...#..#',
    '......##.....##.',
    '................',
    '################',
  ],
  pillars: rosette(['########', '........', '.##.##.#', '.##.##.#', '.##.##.#', '.##.##.#', '.##.##.#', '.##.##.#']),
  knot: rosette(['........', '.###.###', '.#.#.#..', '.####.##', '...#.#..', '.###.##.', '.#....##', '.#.####.']),
  eye: rosette(['........', '........', '......##', '...###..', '.##....#', '#.....##', '#.....##', '.##....#']),
  crown: rosette(['........', '.#....#.', '.##..##.', '.#.##.##', '.#......', '.#######', '........', '.#.#.#.#']),
};

const GEMS = {
  lump: [
    ['.78.', '6654', '.433'],
    ['87.', '654', '.43'],
  ],
  nugget: [
    ['.987', '8865', '754.'],
    ['.97', '876', '64.'],
  ],
  shard: [
    ['.9.', '975', '853', '.3.'],
    ['97', '64'],
  ],
  jewel: [['.97.', '9865', '8754', '7643', '.43.']],
  speck: [
    ['.97', '9865', '.64'],
    ['97', '65', '.4'],
    ['986', '.64'],
  ],
  grain: [['96'], ['9', '5'], ['97', '54']],
  blade: [
    ['..98', '.875', '875.', '64..'],
    ['97', '75'],
  ],
};
const SPOTS = [
  [2, 1],
  [9, 2],
  [5, 6],
  [11, 8],
  [1, 10],
  [7, 12],
  [13, 13],
];
/** Presses pieces of a mineral into rock. */
function ore(roll, base, color, kind, { spots = 5, second } = {}) {
  const t = base;
  SPOTS.slice(0, spots).forEach(([sx, sy], k) => {
    const rows = GEMS[kind][k % GEMS[kind].length];
    const [x, y] = [sx + roll.int(-1, 1), sy + roll.int(-1, 0)];
    rows.forEach((row, j) => {
      [...row].forEach((ch, i) => {
        if (ch === '.') return;
        t.lift(x + i + 1, y + j + 1, -1.3);
        t.lift(x + i, y + j - 1, -0.5);
      });
    });
    rows.forEach((row, j) => {
      [...row].forEach((ch, i) => {
        if (ch !== '.')
          t.dot(
            (x + i + 16) % 16,
            (y + j + 16) % 16,
            second && (i + j + k) % 3 === 0 ? second : color,
            (Number(ch) - 6) * 0.95,
          );
      });
    });
  });
  return t;
}

/** A hanging or standing spike: one of five stacked sections, each wide at the base. */
function spike(roll, color, part, up) {
  const t = new Tile();
  const widths = {
    tip: [1, 1, 1, 2, 2, 3, 3, 4, 4, 4, 5, 5, 5, 6, 6, 6],
    tip_merge: [4, 4, 4, 4, 4, 4, 5, 5, 5, 5, 5, 6, 6, 6, 6, 6],
    frustum: [6, 6, 6, 6, 7, 7, 7, 7, 7, 8, 8, 8, 8, 8, 8, 8],
    middle: [8, 8, 8, 8, 8, 9, 9, 9, 9, 9, 9, 10, 10, 10, 10, 10],
    base: [10, 10, 10, 10, 11, 11, 11, 12, 12, 12, 12, 13, 13, 14, 14, 14],
  }[part];
  const rough = noise(roll, 16, 16, 4, 8);
  for (let k = 0; k < 16; k++) {
    const y = up ? k : 15 - k;
    const w = widths[k];
    const x0 = Math.round(8 - w / 2);
    for (let j = 0; j < w; j++) {
      const across = (j + 0.5) / w;
      t.dot(x0 + j, y, color, 1.8 - across * 4 + rough[y * 16 + x0 + j] * 1.2 - (y % 5 === 0 ? 0.8 : 0));
    }
  }
  return t;
}

/** Soft veins across a pale stone, and a faint edge below and to the right. */
const veined = (t) => {
  t.contrast = 0.6;
  for (const [x, y, l] of [
    [1, 3, 6],
    [6, 4, 5],
    [8, 10, 5],
    [4, 11, 5],
  ])
    t.lift(x, y, -1, l, 1);
  return t.lift(0, 15, -1, 16, 1).lift(15, 0, -1, 1, 15);
};
/** A stone and the blocks cut from it. */
const polished = (base) => (r) => base(r).bevel(0, 0, 16, 16, 1.6, -2);

export default function rock(add) {
  const grey = (r) => stone(r, '7e7e7e');
  add('block/stone', grey);
  add('block/smooth_stone', (r) => slab(r, '9f9f9f', { face: 0.25, light: 0.6, dark: -2.6 }));
  add('block/smooth_stone_slab_side', (r) =>
    strokes(slab(r, 'a8a8a8', { face: 0.4, light: 0.6, dark: -1.8 }), r, { n: 7, len: [3, 6], by: -0.8 })
      .lift(0, 7, -1.8, 16, 1)
      .lift(0, 8, 1, 16, 1),
  );
  add('block/cobblestone', (r) => cobbles(r, '807f80'));
  add('block/mossy_cobblestone', (r) => moss(cobbles(r, '7b7c79'), r, MOSS));

  const brick = (c, o) => (r) => bricks(r, c, { w: 8, h: 8, shift: 4, vary: 0.5, rough: 0.6, ...o });
  const stoneBrick = brick('7a7a7a');
  add('block/stone_bricks', stoneBrick);
  add('block/mossy_stone_bricks', (r) => moss(stoneBrick(r), r, MOSS, 0.26));
  add('block/cracked_stone_bricks', (r) => crack(brick('767676')(r), r, 4));
  add('block/chiseled_stone_bricks', (r) => carve(slab(r, '787778'), CARVINGS.sun));

  const granite =
    (c, by = 1) =>
    (r) =>
      grains(r, c, { n: 70, tones: [-2.6, -1.4, -1, 0, 0, 0, 1, 1.6].map((t) => t * by) });
  add('block/granite', granite('95685a'));
  add('block/polished_granite', polished(granite('9a6c5c', 0.6)));
  const diorite =
    (c, by = 1) =>
    (r) =>
      grains(r, c, { n: 64, tones: [-2.6, -1, 0, 0, 1, 1, 1].map((t) => t * by) });
  add('block/diorite', diorite('bdbcbd'));
  add('block/polished_diorite', polished(diorite('c1c1c3', 0.6)));
  const andesite =
    (c, by = 1) =>
    (r) =>
      mottle(grains(r, c, { n: 50, stretch: 1.6, tones: [-1.4, 0, 0, 0, 1].map((t) => t * by) }), r, { by: 0.4 * by });
  add('block/andesite', andesite('888989'));
  add('block/polished_andesite', polished(andesite('848786', 0.5)));

  add('block/deepslate', (r) => strokes(stone(r, '505053', { by: 0.9, layers: 12 }), r, { n: 8, len: [4, 8], by: -1 }));
  add('block/deepslate_top', (r) => mottle(stone(r, '575759', { layers: 5 }), r, { by: 0.6 }));
  add('block/cobbled_deepslate', (r) => cobbles(r, '4d4d50', { n: 11, stretch: 1.6 }));
  add(
    'block/polished_deepslate',
    polished((r) => stone(r, '484849', { by: 0.5 })),
  );
  const slate = { w: 8, h: 8, shift: 4, vary: 0.6, rough: 0.7, mortar: -3.4 };
  add('block/deepslate_bricks', (r) => bricks(r, '474747', slate));
  add('block/cracked_deepslate_bricks', (r) => crack(bricks(r, '414142', slate), r, 4));
  const tiles = { w: 8, h: 4, shift: 4, vary: 0.7, rough: 0.4, mortar: -2.8 };
  add('block/deepslate_tiles', (r) => bricks(r, '373738', tiles));
  add('block/cracked_deepslate_tiles', (r) => crack(bricks(r, '353536', tiles), r, 4));
  add('block/chiseled_deepslate', (r) => carve(slab(r, '363637'), CARVINGS.eye));
  add('block/reinforced_deepslate_bottom', (r) => slab(r, '4f5250', { face: 0.6 }));
  const rim = (t, c) =>
    t.each(
      (x, y) => (x < 2 || x > 13 || y < 2 || y > 13) && (x + y) % 3 !== 1 && t.dot(x, y, c, x < 2 || y < 2 ? 1 : -1),
    );
  add('block/reinforced_deepslate_side', (r) =>
    carve(rim(stone(r, '565a57'), 'a3a58c'), CARVINGS.eye, 0, 0, { dark: -1.4, lit: 0.6 }),
  );
  add('block/reinforced_deepslate_top', (r) => rim(stone(r, '47494a'), '7a7d6a').lift(5, 5, -1.5, 6, 6));

  const tuff =
    (c, by = 1) =>
    (r) =>
      mottle(grains(r, c, { n: 44, stretch: 1.4, tones: [-2, -1, 0, 0, 1].map((t) => t * by) }), r, { by: 0.3 });
  add('block/tuff', tuff('6c6d67'));
  add('block/polished_tuff', polished(tuff('626864', 0.5)));
  add('block/tuff_bricks', brick('62675f', { h: 8, rough: 0.8 }));
  add('block/chiseled_tuff', (r) => carve(slab(r, '595e57'), CARVINGS.knot));
  add('block/chiseled_tuff_top', polished(tuff('5e635b', 0.6)));
  add('block/chiseled_tuff_bricks', (r) =>
    carve(brick('636760')(r), ['################', '..##....##....##', '##....##....##..'], 0, 5),
  );
  add('block/chiseled_tuff_bricks_top', (r) => slab(r, '6f726b').bevel(4, 4, 8, 8, -1.6, 1.2));

  add('block/calcite', (r) =>
    strokes(mottle(powder(r, 'dfe0dc', { by: 0.4 }), r, { by: 0.5 }), r, { n: 6, len: [3, 6], by: -0.9, down: true }),
  );
  add('block/dripstone_block', (r) =>
    strokes(cobbles(r, '866c5d', { n: 16, stretch: 2, gap: -2, dome: 0.8 }), r, { n: 5, len: [3, 5], by: 0.8 }),
  );
  for (const [name, c] of [
    ['pointed_dripstone', '866c5d'],
    ['sulfur_spike', 'c3b35e'],
  ])
    for (const part of ['tip', 'tip_merge', 'frustum', 'middle', 'base'])
      for (const way of ['up', 'down']) add(`block/${name}_${way}_${part}`, (r) => spike(r, c, part, way === 'up'));

  const column =
    (c, by = 1) =>
    (r) => {
      const t = new Tile().fill(c);
      for (let x = 0, w; x < 16; x += w) {
        w = Math.min(16 - x, r.int(2, 3));
        t.lift(x, 0, r.pick([-0.8, 0, 0.6]) * by, w, 16)
          .lift(x, 0, 1 * by, 1, 16)
          .lift(x + w - 1, 0, -1.5 * by, 1, 16);
      }
      return strokes(t, r, { n: 8, len: [2, 4], by: -1 * by, down: true });
    };
  const hexes = (c) => (r) => {
    const t = new Tile().fill(c);
    t.each((x, y, i) => {
      const e = Math.max(Math.abs(x - 7.5), Math.abs(y - 7.5));
      t.tone[i] += Math.floor(e) % 3 === 1 ? -1.6 : e > 7 ? -1 : 0.6;
    });
    return mottle(t, r, { by: 0.4 });
  };
  add('block/basalt_side', column('49494e'));
  add('block/basalt_top', hexes('515156'));
  add('block/polished_basalt_side', (r) => column('59585c', 0.6)(r).lift(0, 0, 1.2, 16, 1).lift(0, 15, -1.6, 16, 1));
  add('block/polished_basalt_top', (r) => hexes('636365')(r).bevel());
  add('block/smooth_basalt', (r) => mottle(new Tile().fill('49484e'), r, { by: 0.7 }));

  const black =
    (c, by = 1) =>
    (r) =>
      mottle(cobbles(r, c, { n: 12, stretch: 1.5, gap: -1.8 * by, dome: 0.7 * by }), r, { by: 0.4 });
  add('block/blackstone', black('2a2429'));
  add('block/blackstone_top', black('2a242a', 0.7));
  add('block/gilded_blackstone', (r) => ore(r, black('2a2429')(r), 'd9942f', 'grain', { spots: 7 }));
  add(
    'block/polished_blackstone',
    polished((r) => stone(r, '353139', { by: 0.4 })),
  );
  const blackBrick = brick('302b32', { w: 8, h: 4, vary: 0.8, mortar: -2.6 });
  add('block/polished_blackstone_bricks', blackBrick);
  add('block/cracked_polished_blackstone_bricks', (r) => crack(brick('2c262c', { w: 8, h: 4, mortar: -2.6 })(r), r, 4));
  add('block/chiseled_polished_blackstone', (r) => carve(slab(r, '363139'), CARVINGS.crown));

  const layers = (c) => (r) => {
    const t = powder(r, c, { by: 0.5 });
    for (const [y, by] of [
      [0, 1],
      [3, -1.2],
      [4, 0.6],
      [8, -1.6],
      [9, 0.8],
      [12, -0.8],
      [15, -1.4],
    ])
      t.lift(0, y, by, 16, 1);
    return strokes(t, r, { n: 5, len: [3, 6], by: -0.8 });
  };
  for (const [p, side, top, low, smooth, art] of [
    ['', 'd8cb9c', 'e0d6aa', 'd8ca9a', 'dacea0', 'd8cb9b'],
    ['red_', 'bb631f', 'b56221', 'ba621e', 'bd6622', 'b7611e'],
  ]) {
    add(`block/${p}sandstone`, layers(side));
    add(`block/${p}sandstone_top`, (r) => slab(r, top, { face: 0.35, light: 0.7, dark: -0.8 }));
    add(`block/${p}sandstone_bottom`, (r) => cobbles(r, low, { n: 7, gap: -1.6, dome: 0.5 }));
    add(`block/cut_${p}sandstone`, (r) =>
      slab(r, smooth, { face: 0.3, light: 1, dark: -1.6 })
        .lift(0, 2, -1.2, 16, 1)
        .lift(0, 3, 0.8, 16, 1)
        .lift(0, 12, -1.2, 16, 1)
        .lift(0, 13, 0.8, 16, 1),
    );
    add(`block/chiseled_${p}sandstone`, (r) =>
      carve(slab(r, art, { face: 0.3 }), CARVINGS[p ? 'star' : 'sun'], 0, 0, { dark: -2, lit: 1 }),
    );
  }

  add('block/bricks', (r) => bricks(r, '96523f', { w: 8, h: 4, vary: 1, mortarColor: '998e87' }));
  add('block/mud_bricks', (r) => bricks(r, '8c6b51', { w: 8, h: 4, vary: 0.7, mortar: -2.4 }));
  add('block/packed_mud', (r) =>
    strokes(mottle(powder(r, '8e6b50', { by: 0.6 }), r, { by: 0.5 }), r, { n: 7, len: [2, 3], by: 1.4 }),
  );
  add('block/nether_bricks', (r) => bricks(r, '2c161a', { w: 8, h: 4, mortar: -2.4 }));
  add('block/cracked_nether_bricks', (r) => crack(bricks(r, '281418', { w: 8, h: 4, mortar: -2.2 }), r, 4));
  add('block/chiseled_nether_bricks', (r) => carve(slab(r, '2f181c'), CARVINGS.crown));
  add('block/red_nether_bricks', (r) => bricks(r, '46090c', { w: 8, h: 4, mortar: -2.4 }));
  add('block/end_stone', (r) => cobbles(r, 'dcdf9e', { n: 20, gap: -1.6, dome: 0.5, stretch: 1.2 }));
  add('block/end_stone_bricks', (r) => bricks(r, 'dae0a2', { w: 8, h: 4, mortar: -2, vary: 0.4 }));
  add('block/netherrack', (r) =>
    strokes(cobbles(r, '622727', { n: 22, gap: -1.8, dome: 0.9, stretch: 1.5 }), r, { n: 8, len: [2, 3], by: 1.2 }),
  );

  add('block/purpur_block', (r) => bricks(r, 'aa7eaa', { w: 8, h: 8, shift: 0, mortar: -2, vary: 0.4 }));
  const pillar = (c) => (r) => {
    const t = mottle(new Tile().fill(c), r, { by: 0.2 });
    for (const x of [1, 5, 9, 13])
      t.lift(x, 1, -1.4, 1, 14)
        .lift(x + 1, 1, 0.9, 1, 14)
        .lift(x - 1, 1, 0.3, 1, 14);
    return t.lift(0, 0, 1, 16, 1).lift(0, 15, -1.4, 16, 1);
  };
  const capital = (c) => (r) => slab(r, c, { face: 0.2 }).bevel(3, 3, 10, 10, -1.4, 1).bevel(6, 6, 4, 4, 1, -1.2);
  for (const [n, c, top] of [
    ['purpur', 'ac82ac', 'ac80ab'],
    ['quartz', 'ebe6df', 'ebe6df'],
  ]) {
    for (const s of ['_side', '']) add(`block/${n}_pillar${s}`, pillar(c));
    add(`block/${n}_pillar_top`, capital(top));
  }
  for (const s of ['side', 'top']) add(`block/quartz_block_${s}`, () => veined(new Tile().fill('ece6df')));
  add('block/quartz_block_bottom', () => new Tile().fill('ede6e0'));
  add('block/quartz_bricks', (r) => bricks(r, 'ebe5de', { w: 8, h: 8, mortar: -1.8, vary: 0.2, rough: 0.1 }));
  add('block/chiseled_quartz_block', (r) =>
    carve(slab(r, 'e8e3da', { face: 0.1 }), CARVINGS.pillars, 0, 0, { dark: -1.8, lit: 0.6 }),
  );
  add('block/chiseled_quartz_block_top', (r) =>
    carve(slab(r, 'e8e3d9', { face: 0.1 }), CARVINGS.rings, 0, 0, { dark: -1.4, lit: 0.6 }),
  );

  add('block/prismarine', (r) => {
    const t = cobbles(r, '62a292', { n: 14, gap: -2, dome: 0.8, stretch: 1.3 });
    const tint = noise(r, 16, 16, 4, 4);
    return t.each((x, y, i) => tint[i] > 0.3 && t.dot(x, y, '5fa9ae', t.tone[i]));
  });
  add('block/prismarine_bricks', (r) => bricks(r, '63ac9e', { w: 8, h: 8, shift: 4, mortar: -2.2, vary: 0.8 }));
  add('block/dark_prismarine', (r) => {
    const t = new Tile().fill('345c4c');
    // Small lozenges set corner to corner.
    const own = Array.from({ length: 16 }, () => r.pick([-0.8, 0, 0.8]));
    t.each((x, y, i) => {
      const [u, v] = [(x + y) % 16, (x - y + 16) % 16];
      t.tone[i] +=
        own[Math.floor(u / 4) * 4 + Math.floor(v / 4)] +
        (u % 4 === 0 ? 1.2 : u % 4 === 3 ? -2 : 0) +
        (v % 4 === 0 ? -1 : 0);
    });
    return t;
  });

  add('block/resin_block', (r) =>
    mottle(slab(r, 'd9641b', { face: 0.9, light: 1.4, dark: -1.6 }), r, { by: 0.5, fx: 3, fy: 3 }),
  );
  add('block/resin_bricks', (r) => bricks(r, 'ce591a', { w: 8, h: 4, mortar: -2.4, rough: 0.3 }));
  add('block/chiseled_resin_bricks', (r) => carve(slab(r, 'c9551b', { face: 0.3 }), CARVINGS.diamond));
  add('block/resin_clump', (r) => {
    const t = new Tile();
    for (const [x, y, w] of [
      [2, 3, 3],
      [8, 1, 2],
      [11, 5, 3],
      [5, 8, 2],
      [1, 12, 2],
      [9, 12, 4],
    ])
      for (let j = 0; j < Math.min(3, w); j++)
        for (let k = 0; k < w; k++)
          t.dot(x + k, y + j, 'df721f', j === 0 && k === 0 ? 2 : j + k > w ? -1.6 : r.pick([0, 0.6]));
    return t;
  });
  for (const [n, c, by] of [
    ['sulfur', 'beaf66', 1],
    ['cinnabar', '98534e', 1],
  ]) {
    const raw =
      (color, k = 1) =>
      (r) =>
        mottle(cobbles(r, color, { n: 12, gap: -1.7 * k, dome: 0.8 * k, stretch: 1.3 }), r, { by: 0.4 * by * k });
    const dark = n === 'sulfur' ? 'bba95b' : '963937';
    add(`block/${n}`, raw(c));
    add(`block/polished_${n}`, polished(raw(dark, 0.4)));
    add(`block/${n}_bricks`, (r) => bricks(r, dark, { w: 8, h: 4, mortar: -2.4 }));
    add(`block/chiseled_${n}`, (r) => carve(slab(r, dark), CARVINGS[n === 'sulfur' ? 'diamond' : 'knot']));
  }
  add('block/potent_sulfur', (r) => mottle(cobbles(r, 'd3d161', { n: 10, gap: -2.2, dome: 1 }), r, { by: 0.5 }));

  add('block/obsidian', (r) =>
    strokes(mottle(new Tile().fill('110c1b'), r, { by: 1 }), r, { n: 6, len: [2, 4], by: 2.2, lit: -1 }),
  );
  add('block/crying_obsidian', (r) => {
    const t = strokes(mottle(new Tile().fill('170a2a'), r, { by: 1 }), r, { n: 4, len: [2, 4], by: 1.4 });
    for (const [x, y, l] of [
      [3, 1, 4],
      [11, 3, 3],
      [7, 7, 5],
      [13, 10, 4],
      [1, 11, 3],
    ])
      for (let k = 0; k < l; k++) t.dot(x, y + k, '7a1fd0', k === l - 1 ? 2.5 : -1);
    return t;
  });
  add('block/bedrock', (r) => {
    const t = cobbles(r, '555555', { n: 9, gap: -4, dome: 1.8, stretch: 1.6 });
    return t.each((x, y) => t.lift(x, y, r.pick([-1, 0, 0, 1])));
  });

  const ORES = {
    coal: ['2b2a2b', 'lump'],
    iron: ['cda58b', 'nugget'],
    copper: ['cb7253', 'nugget', { second: '5ba587' }],
    gold: ['f3cf45', 'nugget'],
    redstone: ['d01a12', 'speck', { spots: 7 }],
    emerald: ['27c860', 'jewel', { spots: 4 }],
    lapis: ['2450c4', 'speck', { spots: 7 }],
    diamond: ['5fe3dd', 'shard'],
  };
  for (const [n, [c, kind, o]] of Object.entries(ORES)) {
    add(`block/${n}_ore`, (r) => ore(r, grey(r), c, kind, o));
    add(`block/deepslate_${n}_ore`, (r) => ore(r, stone(r, '505053', { by: 0.9, layers: 12 }), c, kind, o));
  }
  const nether = (r) => cobbles(r, '622727', { n: 22, gap: -1.8, dome: 0.9, stretch: 1.5 });
  add('block/nether_gold_ore', (r) => ore(r, nether(r), 'f0c93c', 'grain', { spots: 7 }));
  add('block/nether_quartz_ore', (r) => ore(r, nether(r), 'e8dfd6', 'blade', { spots: 6 }));
  add('block/ancient_debris_side', (r) => {
    const t = stone(r, '60423a', { by: 1.2 });
    for (const [x, y, w, h] of [
      [1, 1, 6, 3],
      [9, 3, 6, 4],
      [2, 7, 7, 3],
      [8, 11, 7, 3],
    ])
      t.bevel(x, y, w, h, 1.6, -2.4).lift(x + 2, y + 1, -1.4, w - 4, 1);
    return t;
  });
  add('block/ancient_debris_top', (r) => {
    const t = new Tile().fill('5f423a');
    t.each((x, y, i) => {
      const a = Math.hypot(x - 7.5, y - 7.5) + Math.atan2(y - 7.5, x - 7.5) * 0.55;
      t.tone[i] += Math.floor(a) % 2 ? -1.8 : 1.2;
    });
    return mottle(t, r, { by: 0.4 });
  });
  for (const [n, c] of [
    ['iron', 'a6886b'],
    ['copper', '9a6a4f'],
    ['gold', 'dea92f'],
  ])
    add(`block/raw_${n}_block`, (r) => {
      const t = cobbles(r, c, { n: 11, gap: -2.2, dome: 1.3 });
      if (n === 'copper')
        for (const [x, y] of [
          [3, 4],
          [10, 2],
          [12, 11],
          [5, 12],
        ])
          t.dot(x, y, '5b8f73', 1)
            .dot(x + 1, y, '5b8f73')
            .dot(x, y + 1, '5b8f73', -1);
      return t;
    });
  add('block/amethyst_block', (r) => facets(r, '8662bf'));
  add('block/budding_amethyst', (r) => {
    const t = facets(r, '8460bb');
    carve(t, ['..#..', '.###.', '##.##', '.###.', '..#..'], 5, 5, { dark: -2.4, lit: 1.8 });
    return t;
  });
  function facets(r, c) {
    const t = cobbles(r, c, { n: 12, gap: -0.6, dome: 2, stretch: 1, width: 0.6 });
    for (const [x, y] of [
      [3, 3],
      [11, 6],
      [6, 12],
    ])
      t.lift(x, y, 2).lift(x + 1, y + 1, 1);
    return t;
  }
  add('block/mangrove_roots_side', (r) => roots(r, '4b3c27', 0.45));
  add('block/mangrove_roots_top', (r) => roots(r, '4b3c27', 0.31));
  for (const s of ['side', 'top'])
    add(`block/muddy_mangrove_roots_${s}`, (r) => {
      const t = mottle(new Tile().fill('3c393c'), r, { by: 0.6 });
      return t.paste(roots(r, mix('4b3c27', '5a4830', 0.5), 0.45));
    });
  function roots(r, c, open) {
    const t = new Tile();
    for (let k = 0; t.ink.filter(Boolean).length < 256 * (1 - open) && k < 60; k++) {
      let x = r.int(0, 15);
      const lean = r.pick([-1, 0, 1]);
      const tone = -1.6 + Math.min(3, k * 0.25);
      for (let y = 0; y < 16; y++) {
        if (r() < 0.35) x += lean;
        for (const [d, by] of [
          [0, 1],
          [1, -1],
        ]) {
          const i = t.i(x + d, y);
          t.ink[i] = t.dye(c);
          t.tone[i] = tone + by;
        }
      }
    }
    return t;
  }
}
