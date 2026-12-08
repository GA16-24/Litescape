// Metal and mineral blocks, and what's forged from them.
import { mix, Tile } from './paint.mjs';
import { carve } from './rock.mjs';
import { crack, ingot, knit, mottle, slab, strokes } from './surfaces.mjs';
import { cut, doorBottom, doorTop } from './wood.mjs';

export const COPPER = { '': 'c06c50', exposed_: 'a17e68', weathered_: '6c996e', oxidized_: '53a385' };

/** Bars, lit on the left: a frame of two rails and three rods. */
function bars(c) {
  const t = new Tile();
  t.settle = false;
  for (const x of [1, 5, 9, 13]) for (let y = 0; y < 16; y++) t.dot(x, y, c, 1).dot(x + 1, y, c, -1.8);
  for (const y of [2, 13]) for (let x = 0; x < 16; x++) t.dot(x, y, c, x % 4 === 1 ? 2 : 0.6).dot(x, y + 1, c, -2.2);
  for (let y = 0; y < 16; y++) t.dot(7, y, c, 1).dot(8, y, c, -1.8);
  return t;
}
/** Two chains seen from two sides, each three pixels wide. */
function chain(c) {
  const t = new Tile();
  t.settle = false;
  const face = ['.8.', '7.5', '7.5', '7.4', '.5.', '.8.', '.5.', '.4.'];
  const edge = ['.7.', '.6.', '.6.', '.8.', '7.5', '7.5', '7.4', '.5.'];
  for (let y = 0; y < 16; y++)
    [face, edge].forEach((rows, k) => {
      for (const [x, ch] of [...rows[y % 8]].entries()) if (ch !== '.') t.dot(x + k * 3, y, c, (Number(ch) - 6) * 1.2);
    });
  return t;
}
/** The lantern's sheet: body at 0,2, top and foot at 0,9, cap at 1,0 and its chain at 11,1. */
function lantern(metal, glow) {
  const t = new Tile();
  t.settle = false;
  t.art(
    [
      '.mMMm.',
      '.mmmd.',
      'MMMMMm',
      'mgGgGd',
      'mGHHgd',
      'mGHHgd',
      'mgGGgd',
      'mgggGd',
      'dddddd',
      'MMMMMm',
      'MmmmmD',
      'MmDDmD',
      'MmDDmD',
      'MmmmmD',
      'mDDDDD',
    ],
    {
      m: [metal, 0],
      M: [metal, 2],
      d: [metal, -2],
      D: [metal, -3],
      g: [glow, -1.5],
      G: [glow, 0.5],
      H: [mix(glow, 'ffffff', 0.55), 0],
    },
  );
  t.clear(0, 0).clear(5, 0).clear(0, 1).clear(5, 1);
  const c = chain(metal);
  return t.paste(c, 11, 1, { w: 3, h: 4 }).paste(c, 11, 6, { w: 3, h: 6 });
}
function plates(r, c) {
  const t = mottle(new Tile().fill(c), r, { by: 0.35 });
  // Four plates, the lower two half a plate across. Wraps, so they join up.
  for (const [x, y] of [
    [0, 0],
    [8, 0],
    [4, 8],
    [12, 8],
  ])
    t.bevel(x, y, 8, 8, 1.2, -1.8)
      .lift(x + 1, y + 1, -1.2)
      .lift(x + 6, y + 1, -1.2)
      .lift(x + 1, y + 6, -1.2)
      .lift(x + 6, y + 6, -1.2);
  return t;
}
/** Weathering: patches a step towards the next stage. */
const worn = (t, r, c, n) => {
  for (let k = 0; k < n; k++) {
    const [x, y, l] = [r.int(0, 15), r.int(0, 15), r.int(2, 4)];
    for (let j = 0; j < l; j++) for (const d of j % 2 ? [0, 1] : [0]) t.ink[t.i(x + j, y + d)] = t.dye(c);
  }
  return t;
};

export default function metal(add) {
  add('block/iron_block', (r) => {
    const t = mottle(new Tile().fill('dcdcdc'), r, { by: 0.15 });
    for (let y = 0; y < 16; y += 4) t.lift(0, y, 1, 16, 1).lift(0, y + 3, -1.6, 16, 1);
    return t.lift(0, 0, 0.8, 1, 16).lift(15, 0, -1.2, 1, 16);
  });
  add('block/gold_block', (r) => ingot(r, 'f5d040'));
  add('block/diamond_block', (r) => {
    const t = ingot(r, '63ece4', { glint: 0 });
    for (let k = 0; k < 10; k++) t.lift(3 + k, 12 - k, 1.4).lift(3 + k, 3 + k, -0.8);
    return t.bevel(5, 5, 6, 6, 1.2, -1.2);
  });
  add('block/emerald_block', (r) => {
    // Cut like a gem: a table in the middle and eight facets around it.
    const t = ingot(r, '2ccb59', { plate: false, glint: 0 });
    return t.each((x, y) => {
      const [u, v] = [x - 7.5, y - 7.5];
      const out = Math.max(Math.abs(u), Math.abs(v), (Math.abs(u) + Math.abs(v)) * 0.75);
      const turn = Math.round(Math.atan2(v, u) / (Math.PI / 4)) * (Math.PI / 4);
      if (out < 3.2) t.lift(x, y, 1.4);
      else if (out < 6) t.lift(x, y, -1.8 * Math.sin(turn + Math.PI / 4));
      else if (out < 6.9) t.lift(x, y, -2);
    });
  });
  add('block/lapis_block', (r) => {
    const t = ingot(r, '20448d', { glint: 0 });
    for (const [x, y] of [
      [4, 5],
      [10, 4],
      [7, 9],
      [5, 12],
      [12, 10],
    ])
      t.dot(x, y, 'c9a54a', 0)
        .lift(x + 1, y, 1.6)
        .lift(x, y + 1, 1.2);
    return t;
  });
  add('block/redstone_block', (r) => {
    const t = ingot(r, 'b01a07', { glint: 0, plate: false });
    t.each((x, y) => {
      const [u, v] = [x - 7.5, y - 7.5];
      const [far, near] = [Math.max(Math.abs(u), Math.abs(v)), Math.min(Math.abs(u), Math.abs(v))];
      const out = far + near * 0.45;
      if (out < 4) t.dot(x, y, 'cc230f', u + v < -3 ? 1 : 0);
      else if (out < 6.4) t.lift(x, y, (u + v < 0 ? 0.8 : -1.8) + (far === Math.abs(v) ? 0.4 : 0));
    });
    return strokes(t, r, { n: 5, len: [1, 2], by: 1 });
  });
  add('block/coal_block', (r) => strokes(ingot(r, '121212', { glint: 0 }), r, { n: 8, len: [2, 4], by: 1.8, lit: -1 }));
  add('block/netherite_block', (r) => {
    const t = ingot(r, '433d40', { glint: 0 });
    return t
      .bevel(4, 4, 8, 8, 1.6, -1.8)
      .lift(7, 1, -1.4, 2, 2)
      .lift(7, 13, -1.4, 2, 2)
      .lift(1, 7, -1.4, 2, 2)
      .lift(13, 7, -1.4, 2, 2);
  });
  add('block/heavy_core', (r) => {
    const t = slab(r, '52565e', { face: 0.4 })
      .bevel(0, 0, 8, 8, 1.6, -2)
      .bevel(8, 0, 8, 8, 1, -2)
      .bevel(0, 8, 8, 8, 1.6, -2.4);
    return t.lift(2, 2, -2, 4, 4).lift(3, 3, 3, 2, 2).lift(2, 10, -2, 4, 4).lift(3, 11, 3, 2, 2).clear(8, 8, 8, 8);
  });
  add('block/lodestone_side', (r) =>
    slab(r, '77787b', { face: 0.5 }).bevel(3, 3, 10, 10, -1.6, 1.2).lift(6, 6, -1.4, 4, 4),
  );
  add('block/lodestone_top', (r) => {
    const t = slab(r, '98999c', { face: 0.4 }).bevel(3, 3, 10, 10, -1.6, 1.2);
    t.art(
      ['..bb..', '.bBBb.', 'bB..Bb', 'bB..Bb', '.bBBb.', '..bb..'],
      { b: ['6d6e72', -1], B: ['8e2f28', 0.5] },
      5,
      5,
    );
    return t;
  });

  const stages = Object.entries(COPPER);
  stages.forEach(([p, c], k) => {
    const next = stages[Math.min(k + 1, 3)][1];
    const aged = (t, r) => (k === 1 || k === 2 ? worn(t, r, mix(c, next, 0.45), 9) : t);
    add(p ? `block/${p}copper` : 'block/copper_block', (r) =>
      aged(mottle(slab(r, c, { face: 0.7, light: 1.2, dark: -1.6 }), r, { by: 0.4 }).bevel(3, 3, 10, 10, 0.9, -0.9), r),
    );
    add(`block/${p}cut_copper`, (r) => aged(plates(r, mix(c, '000000', 0.02)), r));
    add(`block/${p}chiseled_copper`, (r) => aged(carve(slab(r, mix(c, '000000', 0.04)), CHISEL), r));
    add(`block/${p}copper_grate`, (r) => {
      const t = aged(slab(r, c, { face: 0.3 }), r);
      return cut(
        t,
        [2, 6, 10].flatMap((y) =>
          (y === 6 ? [4, 8] : [2, 6, 10, 13]).map((x) => [x, y + (y === 6 ? 0 : 0), x === 13 ? 1 : 2, 3]),
        ),
      );
    });
    for (const [s, lit, on] of [
      ['', 0, 0],
      ['_lit', 1, 0],
      ['_powered', 0, 1],
      ['_lit_powered', 1, 1],
    ])
      add(`block/${p}copper_bulb${s}`, (r) => {
        const t = aged(slab(r, mix(c, '000000', lit ? 0 : on ? 0.1 : 0.12)), r);
        const dark = mix(c, '2a1a14', 0.5);
        const glow = ['ffd796', 'ffdc9c', 'f8d878', 'efcf78'][k];
        t.rect(4, 4, 8, 8, lit ? glow : dark);
        t.each(
          (x, y) =>
            x > 3 &&
            x < 12 &&
            y > 3 &&
            y < 12 &&
            t.lift(x, y, lit ? 2.4 - Math.hypot(x - 7.5, y - 7.5) : x + y < 15 ? 0.8 : -0.8),
        );
        for (const [x, y, w, h] of [
          [7, 1, 2, 3],
          [7, 12, 2, 3],
          [1, 7, 3, 2],
          [12, 7, 3, 2],
        ])
          t.rect(x, y, w, h, on ? 'd8331f' : dark, on ? 1 : 0);
        return t;
      });
    add(`block/${p}copper_door_top`, (r) =>
      cut(doorTop(r, c, 'plain').lift(3, 13, -1.6, 10, 1), [
        [4, 3, 3, 3],
        [9, 3, 3, 3],
        [4, 8, 3, 3],
        [9, 8, 3, 3],
      ]),
    );
    add(`block/${p}copper_door_bottom`, (r) => doorBottom(r, mix(c, '000000', 0.04), 'panes', mix(c, '000000', 0.5)));
    add(`block/${p}copper_trapdoor`, (r) =>
      cut(slab(r, c).bevel(2, 2, 12, 12, -1.4, 1.2), [
        [4, 4, 3, 3],
        [9, 4, 3, 3],
        [4, 9, 3, 3],
        [9, 9, 3, 3],
      ]),
    );
    add(`block/${p}copper_bars`, () => bars(mix(c, '000000', 0.16)));
    add(`block/${p}copper_chain`, () => chain(mix(c, '000000', 0.2)));
    add(`block/${p}copper_lantern`, () => lantern(mix(c, '000000', 0.2), '9fe07a'));
    add(`block/${p}lightning_rod`, () => {
      const t = new Tile();
      t.rect(0, 0, 4, 4, c).bevel(0, 0, 4, 4, 1.6, -2).rect(0, 4, 1, 12, c, 1.2).rect(1, 4, 1, 12, c, -1.6);
      return t.lift(0, 4, 1, 2, 2);
    });
  });
  add('block/lightning_rod_on', () => new Tile().fill('ffffff'));
  add('block/iron_bars', () => bars('8b8d8b'));
  for (const n of ['iron_chain', 'chain']) add(`block/${n}`, () => chain('3d4453'));
  add('block/lantern', () => lantern('474c5a', 'f0a544'));
  add('block/soul_lantern', () => lantern('474c5a', '52c7d0'));
  add('block/iron_door_top', (r) =>
    cut(plate(r), [
      [4, 3, 3, 4],
      [9, 3, 3, 4],
    ])
      .lift(3, 10, -1.4, 10, 1)
      .lift(3, 11, 1, 10, 1),
  );
  add('block/iron_door_bottom', (r) =>
    plate(r).lift(3, 4, -1.4, 10, 1).lift(3, 5, 1, 10, 1).lift(3, 11, -1.4, 10, 1).rect(12, 1, 2, 2, '8a8a8a', -1),
  );
  add('block/iron_trapdoor', (r) =>
    cut(plate(r), [
      [3, 3, 4, 4],
      [9, 3, 4, 4],
      [3, 9, 4, 4],
      [9, 9, 4, 4],
    ]),
  );
  function plate(r) {
    const t = slab(r, 'c5c4c4', { face: 0.2 });
    for (const [x, y] of [
      [1, 1],
      [14, 1],
      [1, 14],
      [14, 14],
    ])
      t.lift(x, y, -2.4);
    return t;
  }
  add('block/anvil', (r) => slab(r, '454545', { face: 0.4, light: 1.4 }));
  const anvilTop = (n) => (r) => {
    const t = crack(
      slab(r, '494949', { face: 0.3 }).bevel(3, 0, 10, 16, 1.4, -1.8).bevel(5, 2, 6, 12, -0.8, 0.8),
      r,
      n,
    );
    return t.clear(0, 0, 3, 16).clear(13, 0, 3, 16);
  };
  add('block/anvil_top', anvilTop(0));
  add('block/chipped_anvil_top', anvilTop(3));
  add('block/damaged_anvil_top', anvilTop(7));
  add('block/spawner', (r) => {
    const t = slab(r, '243042', { face: 0.6, light: 1.6 });
    for (const x of [4, 8, 12]) t.lift(x, 0, -1, 1, 16).lift(x - 1, 0, 0.8, 1, 16);
    return cut(t, [1, 5, 9, 13].flatMap((y) => [1, 5, 9, 13].map((x) => [x, y, 2, 2])).slice(0, 16));
  });
  add('block/end_rod', () => {
    const t = new Tile();
    t.settle = false;
    t.rect(0, 0, 2, 16, 'f1ebe0').lift(1, 0, -1, 1, 16).rect(2, 0, 2, 2, 'ffffff');
    return t.rect(2, 2, 4, 4, 'b3a3a0').bevel(2, 2, 4, 4, 1.5, -2).rect(2, 6, 4, 1, '8d7c7c');
  });
  add('block/cobweb', () => {
    const t = new Tile();
    t.settle = false;
    const c = 'e5e9ea';
    for (let k = 0; k < 16; k++)
      t.dot(k, k, c, 1)
        .dot(15 - k, k, c, 1)
        .dot(k, 8, c)
        .dot(8, k, c);
    for (const r of [3, 6])
      for (let k = -r; k <= r; k++) {
        const bow = Math.abs(k) < r * 0.6 ? -1 : 0;
        t.dot(8 + k, 8 - r - bow, c, -0.5)
          .dot(8 + k, 8 + r + bow, c, -0.5)
          .dot(8 - r - bow, 8 + k, c, -0.5)
          .dot(8 + r + bow, 8 + k, c, -0.5);
      }
    return t;
  });
  add('block/target_side', (r) => target(r, 'ece2d2', 'd8524a'));
  add('block/target_top', (r) => target(r, 'ece2d2', 'd2473b'));
  function target(r, pale, red) {
    const t = knit(r, pale, { by: 0.5 });
    t.each((x, y) => {
      const e = Math.max(Math.abs(x - 7.5), Math.abs(y - 7.5));
      const n = Math.max(e, Math.hypot(x - 7.5, y - 7.5) * 0.82);
      if (n < 1.6 || (n > 3.4 && n < 4.7)) t.dot(x, y, red, n < 1 ? 1 : x + y < 15 ? 0.6 : -0.6);
    });
    return t;
  }
}
const CHISEL = [
  '',
  '.##############.',
  '.#............#.',
  '.#.##########.#.',
  '.#.#........#.#.',
  '.#.#.######.#.#.',
  '.#.#.#....#.#.#.',
  '.#.#.#.##.#.#.#.',
  '.#.#.#.##.#.#.#.',
  '.#.#.#....#.#.#.',
  '.#.#.######.#.#.',
  '.#.#........#.#.',
  '.#.##########.#.',
  '.#............#.',
  '.##############.',
];
