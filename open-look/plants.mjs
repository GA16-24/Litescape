// What grows: flowers, crops, saplings, fungi, vines, corals and crystals.
import { mix, noise, Tile } from './paint.mjs';
import { blade, blank, leaf, rows, shape, stem, tuft } from './sprites.mjs';
import { cobbles, fibres, leaves, mottle, planks, strokes } from './surfaces.mjs';

const GREEN = '4c8a2c';

const HEADS = {
  puff: rows(`
    .###.
    #####
    ##o##
    #####
    .###.`),
  bell: rows(`
    .##.
    ####
    ####
    #..#`),
  cup: rows(`
    #.#.#
    #####
    #####
    .###.`),
  daisy: rows(`
    .##.##.
    ###.###
    ##ooo##
    .#ooo#.
    ##ooo##
    ###.###
    .##.##.`),
  poppy: rows(`
    .##.##.
    #######
    ###o###
    #######
    .##.##.`),
  flame: rows(`
    ..#....
    ..##.#.
    .##.##.
    .#####.
    ##ooo##
    .#ooo#.
    ..###..`),
  orchid: rows(`
    .#...#.
    ##.#.##
    .#####.
    ..#o#..
    .##.##.
    .#...#.`),
  ball: rows(`
    ..###..
    .#####.
    #######
    #######
    #######
    .#####.
    ..###..`),
  eye: rows(`
    #.###.#
    #######
    ##ooo##
    .#ooo#.
    ##ooo##
    #######
    #.###.#`),
};
function flower({ head, color, eye = color, green = GREEN, y = 4, heads = 1, sprigs = 2, foot = 15 }) {
  const t = blank();
  const art = HEADS[head];
  const spots =
    heads === 1
      ? [[7, y]]
      : [
          [7, y],
          [3, y + 4],
          [11, y + 3],
          [5, y + 1],
        ].slice(0, heads);
  for (const [x, top] of spots) {
    let px = x;
    for (let k = top + art.length - 1; k <= foot; k++) {
      t.dot(px, k, green, k % 5 === 0 ? 1 : 0);
      if (k > 9 && px !== 7) px += px < 7 ? 1 : -1;
    }
  }
  if (sprigs > 0) leaf(t, 6, foot - 1, -1, 4, green);
  if (sprigs > 1) leaf(t, 8, foot - 3, 1, 4, green);
  if (sprigs > 2) blade(t, 5, foot, 7, -2, green, { wide: 0.5 });
  if (sprigs > 3) blade(t, 9, foot, 6, 2, green, { wide: 0.5 });
  for (const [x, top] of spots) shape(t, art, { '#': color, o: [eye, 0.5] }, x - Math.floor(art[0].length / 2), top);
  return t;
}

/** A little round-headed, pointed or spreading tree. */
const TREES = {
  round: `
    .....####....
    ...########..
    ..##########.
    .############
    .###########.
    ..##########.
    ...#######...
    .....##......`,
  spread: `
    ..######.....
    .#########...
    ############.
    .##..########
    ......######.`,
  point: `
    .....##.....
    .....###....
    ....####....
    ...######...
    ....#####...
    ...#######..
    ..#########.
    ...#######..
    .##########.
    ...######...`,
  tall: `
    ....###....
    ...#####...
    ..#######..
    ..########.
    .#########.
    ..########.
    .##########
    ..#######..
    ...#####...
    ....##.....`,
};
function sapling(r, form, leafy, trunk, accent) {
  const t = blank();
  const art = rows(TREES[form]);
  stem(t, 7, art.length - 1, 15, trunk, 2);
  t.dot(6, 15, trunk, -1)
    .dot(9, 15, trunk, -2)
    .dot(5, art.length + 1, trunk)
    .dot(6, art.length + 2, trunk);
  shape(t, art, { '#': leafy }, Math.round((16 - art[0].length) / 2), 0);
  t.each((x, y, i) => {
    if (!t.solid(x, y) || y > art.length - 1 || t.ink[i] !== t.dye(leafy)) return;
    const v = (x * 5 + y * 3 + (y % 2)) % 7;
    t.tone[i] += v === 0 ? 1.4 : v === 3 ? -1.8 : 0;
    if (r() < 0.08 && (x + y) % 3 === 0) t.ink[i] = 0;
    else if (accent && v === 5) t.dot(x, y, accent, 0.5);
  });
  return t;
}

/** Four plants along a crop's row, no two as tall: blades fanning out, each with a leaf on its end when broad is set. */
function clumps(r, color, h, { root, stalk = color, broad = false } = {}) {
  const t = blank();
  const less = r.shuffle([0, 1, 1, 2]);
  for (const [k, x] of [2, 6, 10, 13].entries()) {
    const base = root ? 13 : 15;
    const tall = Math.max(2, h - less[k]);
    for (const u of r.shuffle(tall < 4 ? [-1, 0, 1] : [-1, -0.6, 0, 0.5, 1])) {
      const high = Math.max(2, Math.round(tall * (1 - Math.abs(u) * 0.4) - r()));
      const lean = Math.round(u * Math.min(3, tall / 2));
      blade(t, x, base, high, lean, u === 0 ? stalk : color, { dark: -2.4, tip: 1.2 });
      if (broad && high > 3)
        shape(t, r.pick(['##.|###|.##', '.##|###|##.', '##|##']).split('|'), { '#': color }, x + lean - 1, base - high);
    }
    if (root)
      t.rect(x - 1, 14, 2, 2, root)
        .lift(x - 1, 14, 1, 2, 1)
        .lift(x, 15, -1);
  }
  return t;
}
/** Wheat: stalks of uneven height, with ears once it's ripening. */
function wheat(r, stage) {
  const t = blank();
  const h = [2, 4, 6, 8, 10, 11, 12, 13][stage];
  const straw = ['2f8f2a', '2f8f2a', '2d8d20', '2a8a18', '328d14', '5c9320', 'a3912f', 'b69c46'][stage];
  const less = r.shuffle([0, 1, 3, 0, 2, 1]);
  for (const [k, x] of [1, 4, 6, 9, 12, 14].entries()) {
    const tall = Math.max(2, h - less[k]);
    blade(t, x, 15, tall, 0, straw, { dark: -2, tip: 0.6 });
    for (const [dir, at] of [
      [-1, 0.35],
      [1, 0.55],
    ]) {
      const y = 15 - Math.round(tall * at);
      t.dot(x + dir, y, straw, 0.4);
      if (stage > 2) t.dot(x + dir, y - 1, straw, 1.2);
    }
    if (stage > 5) {
      const ear = stage === 7 ? 'd8b75c' : 'b9a640';
      const y = 16 - tall;
      t.dot(x, y - 3, ear, 1.8)
        .rect(x - (k % 2), y - 2, 2, 3, ear)
        .lift(x - (k % 2), y - 2, 1.2, 1, 3)
        .lift(x + 1 - (k % 2), y, -1.6, 1, 1)
        .dot(x, y + 1, ear, -2);
    }
  }
  return t;
}

/** A vine: wandering strands set with leaves. */
function vine(r, color, { strands = [2, 6, 10, 14], from = 0, to = 16, leafy = 0.5, stalk = color, size = 2 } = {}) {
  const t = blank();
  for (const x0 of strands) {
    let x = x0;
    const end = to === 16 ? 16 : Math.max(from + 4, to + r.int(-4, 2));
    for (let y = from; y < end; y++) {
      t.dot(x, y, stalk, -0.6);
      if (r() < leafy) {
        const d = r.pick([-1, 1]);
        for (let k = 1; k <= size; k++) t.dot(x + d * k, y, color, 1.4 - k * 0.4).dot(x + d * k, y + 1, color, -1.2);
        t.dot(x + d, y - 1, color, 1.6);
      }
      if (y % 4 === 3) x = Math.max(x0 - 1, Math.min(x0 + 1, x + r.pick([-1, 1])));
    }
  }
  return t;
}

/** A branching coral, growing up from the middle of the floor. */
function branches(r, color, { n = 5, thick = 2, knob = 0, t = blank(), top = 2 } = {}) {
  for (let k = 0; k < n; k++) {
    const aim = n === 1 ? 0 : (k / (n - 1)) * 2 - 1;
    let x = 7 + aim * 1.5;
    const end = top + Math.abs(aim) * 4 + r.int(0, 2);
    for (let y = 15; y >= end; y--) {
      const px = Math.round(x);
      t.dot(px, y, color, 1);
      for (let j = 1; j < thick; j++) t.dot(px + j, y, color, -0.6 * j);
      x += aim * 0.75 * (y < 13 ? 1 : 0.3);
      if (y === Math.round(end) && knob) t.rect(px - 1, y - 1, knob, knob, color, 1.8).dot(px + 1, y + 1, color, -1);
    }
    if (r() < 0.8) {
      const [bx, by] = [Math.round(7 + aim * 4), Math.round((15 + end) / 2)];
      for (let j = 0; j < 3; j++) t.dot(bx + j * (aim < 0 ? -1 : 1), by - j, color, 0.8);
    }
  }
  return t;
}
/** A coral fan seen from above: ribs spreading from its middle. */
function fan(r, color, ribs, bend) {
  const t = blank();
  for (let k = 0; k < ribs; k++) {
    const a = ((k + 0.3) / ribs) * Math.PI * 2;
    const far = 6.4 + r() * 1.4;
    for (let d = 1; d < far; d += 0.5) {
      const b = a + bend * d * 0.06;
      const [x, y] = [Math.round(7.5 + Math.cos(b) * d), Math.round(7.5 + Math.sin(b) * d)];
      t.dot(x, y, color, 1.4 - d * 0.3 + (y < 8 ? 0.4 : -0.4));
      if (d > 3 && k % 2) t.dot(x + 1, y, color, -1);
    }
  }
  return t;
}
const CORALS = {
  tube: ['3257cb', { n: 4, thick: 3, top: 3 }, 9, 0],
  brain: ['cb589d', { n: 3, thick: 3, knob: 3, top: 5 }, 11, 2],
  bubble: ['a31ca0', { n: 5, thick: 2, knob: 3, top: 4 }, 8, -2],
  fire: ['a6262f', { n: 6, thick: 2, top: 1 }, 13, 1],
  horn: ['d3c03f', { n: 5, thick: 2, top: 2 }, 7, 3],
};

/** Crystals on the floor: each a leaning wedge with a lit left face. */
function crystals(color, list) {
  const t = blank();
  for (const [x, h, w, lean] of list)
    for (let k = 0; k < h; k++) {
      const left = Math.round(x + (lean * k) / h);
      const now = k > h - w ? Math.max(1, h - k) : w;
      for (let j = 0; j < now; j++)
        t.dot(left + j, 15 - k, color, (j === 0 ? 2 : j === now - 1 ? -2 : 0) + (k / h) * 1.4 - 0.7);
    }
  return t;
}

function mushroom(_r, cap, { wide = 6, spots, y = 9 } = {}) {
  const t = blank();
  t.rect(7, y + 3, 2, 13 - y, 'd9cdb8').lift(8, y + 3, -1.2, 1, 13 - y);
  const x = 8 - Math.floor(wide / 2);
  const row = (inset) => '.'.repeat(inset) + '#'.repeat(wide - 2 * inset) + '.'.repeat(inset);
  shape(t, wide < 8 ? [1, 0, 0].map(row) : [3, 1, 0, 0].map(row), { '#': cap }, x, y - (wide < 8 ? 0 : 1));
  if (spots)
    t.dot(x + 1, y + 1, spots, 1)
      .dot(x + 4, y, spots, 1)
      .dot(x + 5, y + 2, spots);
  return t;
}

export default function plants(add) {
  // Grasses and shrubs. The grey ones take their color from the biome.
  add('block/short_grass', (r) => tuft(r, '929292', { n: 11, h: [5, 13], spread: 6.5, lean: 4, wide: 0.25 }));
  add('block/tall_grass_bottom', (r) => tuft(r, '808080', { n: 13, h: [14, 20], spread: 6.5, lean: 2, wide: 0.9 }));
  add('block/tall_grass_top', (r) => tuft(r, '979797', { n: 9, h: [5, 13], spread: 6, lean: 3, wide: 0.5 }));
  const fern = (_r, c, h, t = blank()) => {
    for (const [x, tall, lean] of [
      [7, h, 0],
      [6, h - 3, -5],
      [9, h - 3, 5],
      [7, h - 6, -6],
      [8, h - 6, 6],
    ])
      for (let k = 0; k < tall; k++) {
        const u = k / tall;
        const px = Math.round(x + lean * u);
        t.dot(px, 15 - k, c, -1.4 + u * 2);
        if (k % 2 === 0 && k > 2)
          for (let j = 1; j <= Math.ceil((1 - u) * 2.6); j++)
            t.dot(px - j, 15 - k - (j > 1), c, u).dot(px + j, 15 - k - (j > 1), c, u - 1.4);
      }
    return t;
  };
  add('block/fern', (r) => fern(r, '7c7c7c', 13));
  add('block/large_fern_bottom', (r) =>
    fern(r, '848484', 16, tuft(r, '848484', { n: 11, h: [12, 18], spread: 5, lean: 4 })),
  );
  add('block/large_fern_top', (r) => fern(r, '7d7d7d', 14));
  add('block/bush', (r) => {
    const t = leaves(r, '7d7d7d', { gaps: 0.14, size: 3, n: 34 });
    t.settle = false;
    t.each(
      (x, y) => (Math.hypot(x - 7.5, (y - 8.5) * 1.15) > 8 - ((x * 5 + y * 3) % 4) * 0.7 || y > 13) && t.clear(x, y),
    );
    for (const [x, y] of [
      [4, 12],
      [7, 10],
      [10, 12],
    ])
      stem(t, x, y, 15, '6a6a6a');
    return t;
  });
  add('block/short_dry_grass', (r) => tuft(r, 'bb9f6c', { n: 7, h: [3, 8], spread: 5, lean: 4, wide: 0.3 }));
  add('block/tall_dry_grass', (r) => tuft(r, 'c5ac7b', { n: 11, h: [8, 15], spread: 6, lean: 3 }));
  const twigs = (color, n) => (r) => {
    const t = branches(r, color, { n, thick: 1, top: 3 });
    for (let k = 0; k < 14; k++) {
      const [x, y] = [r.int(1, 14), r.int(3, 11)];
      if (t.solid(x, y)) t.dot(x + 1, y - 1, color, 0.6).dot(x + 2, y - 2, color, 1.2);
      if (t.solid(x, y)) t.dot(x - 1, y - 1, color, -0.4);
    }
    return t;
  };
  add('block/dead_bush', twigs('6f5230', 7));
  add('block/red_shrub', (r) => {
    const t = leaves(r, '7e2517', { gaps: 0.1, size: 1, n: 70 });
    t.settle = false;
    t.each((x, y) => (Math.hypot(x - 7.5, (y - 12) * 1.15) > 9 + ((x * 3) % 2) || y > 13) && t.clear(x, y));
    for (const x of [5, 7, 9]) stem(t, x, 11, 15, '5a3a22');
    return t;
  });
  const fireflies = (t, on) => {
    for (const [x, y] of [
      [3, 5],
      [11, 3],
      [8, 8],
      [13, 10],
      [5, 11],
    ])
      t.dot(x, y, on ? 'b8b084' : 'e6dc8a', on ? 0 : 1);
    return t;
  };
  add('block/firefly_bush', (r) =>
    fireflies(tuft(r, '56522b', { n: 14, h: [8, 15], spread: 6.5, lean: 3, wide: 0.7 }), 0),
  );
  add('block/firefly_bush_emissive', () => fireflies(blank(), 1));

  // Flowers.
  const flowers = {
    dandelion: { head: 'puff', color: 'f4cb22', eye: 'f9e36b', y: 7 },
    golden_dandelion: { head: 'puff', color: 'e8942a', eye: 'f0c45a', y: 7, green: '7a4a22', sprigs: 3 },
    poppy: { head: 'poppy', color: 'cb2e22', eye: '2a1410', y: 5, sprigs: 3, green: '4c7a2c' },
    blue_orchid: { head: 'orchid', color: '2bb5e2', eye: 'd7ecf5', y: 4, green: '3f8f4a' },
    allium: { head: 'ball', color: 'bd86e0', y: 1, green: '6f9a4c' },
    oxeye_daisy: { head: 'daisy', color: 'eff2ee', eye: 'f2cb3a', y: 3, green: '6f9f48' },
    cornflower: { head: 'poppy', color: '4f74e0', eye: '2c3f9a', y: 4, green: '4f8a4a', sprigs: 3 },
    wither_rose: { head: 'cup', color: '26211f', eye: '3a2b2b', y: 4, green: '2c331a', sprigs: 3 },
    torchflower: { head: 'flame', eye: 'e0a03a', color: 'd86c2c', y: 1, green: '35604f', sprigs: 4 },
  };
  for (const [n, o] of Object.entries(flowers)) add(`block/${n}`, () => flower(o));
  for (const [n, c] of Object.entries({ red: 'd6281c', orange: 'ea7d22', white: 'eef0ee', pink: 'eeb2cf' }))
    add(`block/${n}_tulip`, () => {
      const t = stem(blank(), 7, 7, 15, '3f9a22');
      for (const [x, h, lean] of [
        [5, 9, -3],
        [9, 10, 3],
        [6, 6, -1],
        [8, 7, 1],
      ])
        blade(t, x, 15, h, lean, '3f9a22', { wide: 0.7 });
      return shape(t, ['#.##', '####', '####', '.##.'], { '#': c }, 5, 3);
    });
  add('block/azure_bluet', (r) => {
    const t = tuft(r, '78b44c', { n: 9, h: [4, 10], spread: 5, lean: 3, wide: 0.6 });
    for (const [x, y] of [
      [7, 5],
      [3, 8],
      [11, 7],
      [9, 10],
    ])
      t.art(['.w.', 'wyw', '.w.'], { w: ['f2f5f4', 0.5], y: 'f0d244' }, x - 1, y - 1);
    return t;
  });
  add('block/lily_of_the_valley', (_r) => {
    const t = blank();
    blade(t, 5, 15, 12, -3, '5f9a3f', { wide: 0.9 });
    blade(t, 9, 15, 11, 4, '5f9a3f', { wide: 0.9 });
    blade(t, 7, 15, 12, 4, '79b04f');
    for (const [x, y] of [
      [8, 4],
      [10, 6],
      [6, 6],
      [9, 9],
    ])
      t.dot(x, y, 'f6f8f6', 1)
        .dot(x + 1, y, 'f6f8f6')
        .dot(x, y + 1, 'f6f8f6', -0.5)
        .dot(x + 1, y + 1, 'e1e8e0', -1);
    return t;
  });
  add('block/open_eyeblossom', () =>
    flower({ head: 'eye', color: '85808a', eye: 'ee8a26', y: 2, green: '6a6670', sprigs: 3 }),
  );
  add('block/closed_eyeblossom', () => flower({ head: 'cup', color: '74696c', y: 4, green: '66605f', sprigs: 3 }));
  add('block/open_eyeblossom_emissive', () => shape(blank(), HEADS.eye, { o: 'ee8a26' }, 4, 2));
  add('block/pink_petals', (r) => petals(r, 'f7b5db', 'e57fb8', 'fbe9a0'));
  add('block/wildflowers', (r) => petals(r, 'f2dc76', 'f5f2ea', 'e8a83a', 0.3));
  function petals(r, c, d, eye) {
    const t = blank();
    for (const [x, y, k] of [
      [3, 2, 0],
      [11, 1, 1],
      [1, 10, 1],
      [9, 9, 0],
      [13, 5, 0],
      [5, 12, 1],
      [12, 12, 0],
      [0, 5, 0],
    ]) {
      const col = k ? mix(c, d, 0.55) : c;
      t.art(['.#.', '#o#', '.#.'], { '#': [col, r.pick([0, 1])], o: eye }, x, y).dot(x, y, col, -1);
    }
    return t;
  }
  for (const n of ['pink_petals_stem', 'wildflowers_stem']) add(`block/${n}`, () => blank().rect(0, 4, 1, 3, 'a9a9a9'));
  add('block/cactus_flower', (_r) => {
    const t = blank();
    for (const [x, lean] of [
      [4, -4],
      [6, -2],
      [8, 1],
      [10, 4],
      [7, 0],
    ])
      blade(t, x, 15, 9 + (x % 3), lean, 'd87a8c', { wide: 1 });
    return t.rect(6, 13, 4, 3, '7c9a3a', -1);
  });

  // Tall flowers.
  const heads2 = (_r, t, color, list) => {
    for (const [x, y] of list) shape(t, ['.##.', '####', '####', '.##.'], { '#': color }, x, y, { by: 1.3 });
    return t;
  };
  const shrub = (r, green, gaps) => {
    const t = blank();
    for (const x of [4, 7, 10]) stem(t, x, 0, 15, green, 1);
    for (let y = 2; y < 15; y += 3)
      for (const [x, d] of [
        [4, -1],
        [7, 1],
        [10, 1],
        [7, -1],
        [4, 1],
        [10, -1],
      ])
        if (r() > gaps) leaf(t, x + d, y + (x % 2), d, 4, green);
    return t;
  };
  add('block/rose_bush_bottom', (r) =>
    heads2(r, shrub(r, '4d6a22', 0.1), 'c62a22', [
      [1, 3],
      [10, 8],
      [5, 11],
    ]),
  );
  add('block/rose_bush_top', (r) =>
    heads2(r, shrubTop(r, '4d6a22'), 'd02c24', [
      [2, 8],
      [9, 3],
      [6, 10],
      [11, 11],
      [5, 2],
    ]),
  );
  add('block/peony_bottom', (r) =>
    heads2(r, shrub(r, '3f6048', 0.1), 'c893c8', [
      [10, 3],
      [2, 6],
    ]),
  );
  add('block/peony_top', (r) =>
    heads2(r, shrubTop(r, '40603f'), 'b09ac0', [
      [1, 8],
      [9, 2],
      [5, 5],
      [11, 10],
      [4, 0],
      [7, 11],
    ]),
  );
  add('block/lilac_bottom', (r) =>
    heads2(r, shrub(r, '5f7248', 0.5), 'b487c4', [
      [2, 1],
      [11, 3],
      [7, 7],
      [4, 5],
      [9, 0],
    ]),
  );
  add('block/lilac_top', (r) =>
    heads2(r, shrubTop(r, '6a8048'), 'b98cc0', [
      [3, 6],
      [8, 1],
      [6, 4],
      [9, 8],
      [4, 10],
    ]),
  );
  function shrubTop(_r, green) {
    const t = blank();
    for (const x of [5, 9]) stem(t, x, 5, 15, green);
    for (let y = 7; y < 15; y += 3) leaf(leaf(t, 4, y, -1, 4, green), 10, y + 1, 1, 4, green);
    return t;
  }
  add('block/sunflower_bottom', (_r) => {
    const t = stem(blank(), 7, 0, 15, '3c8a24', 2);
    for (const [x, y, d] of [
      [6, 4, -1],
      [9, 7, 1],
      [6, 11, -1],
      [9, 14, 1],
    ])
      leaf(t, x, y, d, 6, '3c8a24');
    return t;
  });
  add('block/sunflower_top', () =>
    leaf(leaf(stem(blank(), 7, 5, 15, '35841e', 2), 6, 12, -1, 5, '35841e'), 9, 10, 1, 5, '35841e'),
  );
  const disc = (petal, heart) => {
    const t = blank();
    return t.each((x, y) => {
      const [dx, dy] = [x - 7.5, y - 7.5];
      const d = Math.hypot(dx, dy);
      if (d < 2.6) t.dot(x, y, heart, (x + y) % 2 ? 0.8 : -0.8);
      else if (d < 4.6 + (Math.sin(Math.atan2(dy, dx) * 8) > 0.2 ? 0.9 : -0.5))
        t.dot(x, y, petal, dx + dy < 0 ? 1 : -1);
    });
  };
  add('block/sunflower_front', () => disc('fbd03c', 'd89a2a'));
  add('block/sunflower_back', () => disc('3c8a26', '2f7020'));

  // Crops.
  for (let k = 0; k < 8; k++) add(`block/wheat_stage${k}`, (r) => wheat(r, k));
  for (let k = 0; k < 4; k++) {
    const h = [3, 5, 8, 11][k];
    add(`block/carrots_stage${k}`, (r) =>
      clumps(r, k ? '3f8128' : '2d6e28', h, { root: k === 3 ? 'ef8a24' : undefined }),
    );
    add(`block/potatoes_stage${k}`, (r) =>
      clumps(r, '54882f', h - 1, { broad: true, root: k === 3 ? 'cfa85a' : undefined }),
    );
    add(`block/beetroots_stage${k}`, (r) =>
      clumps(r, '47872a', k === 3 ? 10 : h, {
        broad: true,
        stalk: k > 1 ? '8e2a34' : '47872a',
        root: k === 3 ? '9c2e30' : undefined,
      }),
    );
  }
  for (let k = 0; k < 3; k++)
    add(`block/nether_wart_stage${k}`, () => {
      const t = blank();
      for (const x of [1, 5, 9, 13]) {
        const h = [4, 8, 12][k];
        stem(t, x, 16 - h + 1, 15, '5e1518', 2);
        shape(
          t,
          k === 0 ? ['##', '##'] : ['.##.', '####', '####', '.##.'].slice(0, 2 + k),
          { '#': '861418' },
          x - (k ? 1 : 0),
          15 - h,
        );
        if (k > 1) shape(t, ['##', '##'], { '#': '861418' }, x + (x % 2 ? 1 : -1), 10);
      }
      return t;
    });
  for (const n of ['melon', 'pumpkin']) {
    add(`block/${n}_stem`, () => {
      const t = blank();
      for (let y = 0; y < 16; y++) t.dot(7 + ((y >> 2) % 2), y, '9a9a9a', 1 - (y % 4) * 0.4);
      for (const [x, y, d] of [
        [6, 4, -1],
        [9, 8, 1],
        [6, 12, -1],
      ])
        leaf(t, x, y, d, 4, '9a9a9a');
      return t;
    });
    add(`block/attached_${n}_stem`, () => {
      const t = blank();
      for (let x = 0; x < 9; x++)
        t.dot(x, 8 + Math.round(Math.sin(x / 2)), '8d8d8d', 0.6).dot(x, 9 + Math.round(Math.sin(x / 2)), '8d8d8d', -1);
      for (let y = 10; y < 16; y++) t.dot(8, y, '8d8d8d', 0);
      return leaf(t, 5, 6, -1, 4, '8d8d8d');
    });
  }
  add('block/torchflower_crop_stage0', () =>
    leaf(leaf(stem(blank(), 7, 11, 15, '286a49', 2), 6, 14, -1, 4, '286a49'), 9, 13, 1, 4, '286a49'),
  );
  add('block/torchflower_crop_stage1', () =>
    flower({ head: 'cup', color: '8a6a4a', y: 6, green: '2f6f4c', sprigs: 4 }),
  );
  add('block/pitcher_crop_bottom', (r) => cobbles(r, '643a25', { n: 12, gap: -1.5 }));
  add('block/pitcher_crop_top', (r) => {
    const t = mottle(new Tile().fill('c2a667'), r, { by: 0.6 });
    return t.rect(6, 6, 4, 4, '8a6a3a', -1);
  });
  add('block/pitcher_crop_side', (r) => fibres(r, 'b27e51').lift(0, 10, 1.4, 16, 1).lift(0, 15, -1.6, 16, 1));
  for (let k = 1; k < 5; k++)
    add(`block/pitcher_crop_bottom_stage_${k}`, () => {
      const G = ['', '95a35c', '6f8050', '6f8050', '6f8050'];
      const t = stem(blank(), 7, k === 1 ? 9 : k === 2 ? 4 : 0, 15, G[k], 2);
      blade(t, 5, 15, 5 + k * 2, -4, G[k], { wide: 0.9 });
      blade(t, 9, 15, 4 + k * 2, 5, G[k], { wide: 0.9 });
      return k > 2 ? leaf(leaf(t, 6, 6, -1, 5, '6b8560'), 9, 4, 1, 5, '6b8560') : t;
    });
  add('block/pitcher_crop_top_stage_3', () =>
    shape(
      stem(blank(), 7, 8, 15, '7a9a72', 2),
      ['..####..', '.######.', '########', '########', '.######.', '..####..'],
      { '#': '9cc49a' },
      4,
      5,
    ),
  );
  add('block/pitcher_crop_top_stage_4', () =>
    shape(
      stem(blank(), 7, 10, 15, '6f8a78', 2),
      [
        '.##..##..##.',
        '############',
        '.##########.',
        '..oooooooo..',
        '..########..',
        '..########..',
        '...######...',
        '....####....',
      ],
      { '#': '7f94c8', o: '4f5f9e' },
      2,
      4,
    ),
  );
  for (let k = 0; k < 4; k++)
    add(`block/sweet_berry_bush_stage${k}`, (r) => {
      const t = leaves(r, k ? '32603a' : '2c5c38', { gaps: 0.06, size: 2, n: 60 });
      t.settle = false;
      const reach = [4.6, 8.6, 9, 9.4][k];
      t.each(
        (x, y) =>
          Math.hypot(x - 7.5, (y - 16) * [0.8, 0.66, 0.64, 0.6][k]) > reach - ((x * 5 + y * 3) % 3) * 0.7 &&
          t.clear(x, y),
      );
      if (k > 1)
        for (const [x, y] of [
          [4, 7],
          [10, 5],
          [7, 11],
          [12, 10],
          [3, 12],
          [6, 4],
          [9, 8],
          [1, 9],
        ].slice(0, k === 2 ? 3 : 8))
          t.dot(x, y, 'c8243c', 1.5)
            .dot(x + 1, y, 'c8243c')
            .dot(x, y + 1, 'a01a30', -0.5)
            .dot(x + 1, y + 1, 'a01a30', -1.5);
      return t;
    });
  const pod = (w, h, c) => {
    const t = blank();
    t.rect(0, 0, w, w, c).bevel(0, 0, w, w, 1.2, -1.2);
    t.rect(16 - w, 4, w, h, c).bevel(16 - w, 4, w, h, 1.4, -1.6);
    if (w === 4) t.paste(t.copy(), 0, 0).rect(11, 4, 4, h, c).bevel(11, 4, 4, h, 1.4, -1.6);
    if (w === 6) t.rect(9, 4, 6, h, c).bevel(9, 4, 6, h, 1.4, -1.6).clear(15, 4, 1, h);
    const x0 = w === 4 ? 11 : w === 6 ? 9 : 8;
    for (let x = x0 + 1; x < x0 + w - 1; x += 2) t.lift(x, 5, -1.2, 1, h - 2);
    return t.rect(12, 0, 1, 4, '7c8a3a').rect(13, 0, 2, 1, '7c8a3a', 1);
  };
  add('block/cocoa_stage0', () => pod(4, 5, '84883c'));
  add('block/cocoa_stage1', () => pod(6, 7, '946b34'));
  add('block/cocoa_stage2', () => pod(8, 9, '9c5c28'));

  // Saplings.
  const young = {
    oak: ['round', '4f7a2a', '7a5c34'],
    spruce: ['point', '2f4a2c', '4a3420'],
    birch: ['tall', '84a852', 'd6d3c8'],
    jungle: ['tall', '33661a', '5c4a22'],
    acacia: ['spread', '7f8520', '7a6f62'],
    dark_oak: ['round', '3a6a22', '4a3420'],
    cherry: ['round', 'eaa8c4', '5a3a42', 'f8dbe6'],
    pale_oak: ['round', '7a7c72', '5c5450'],
    poplar: ['point', 'a85a28', '5a4632', 'd08a34'],
  };
  for (const [n, [form, c, trunk, accent]] of Object.entries(young))
    add(`block/${n}_sapling`, (r) => sapling(r, form, c, trunk, accent));
  add('block/mangrove_propagule', () => {
    const t = blank();
    shape(t, ['..###..', '.#####.', '#######', '.##.##.', '#..#..#', '...#...'], { '#': '5fae4c' }, 4, 1);
    return t.rect(7, 7, 1, 9, '6fb85c', 0.6).rect(8, 7, 1, 9, '6fb85c', -1.2).rect(7, 14, 2, 2, '7a5a3c');
  });
  add('block/mangrove_propagule_hanging', () => {
    const t = blank();
    t.rect(0, 0, 2, 3, '8a7a44')
      .rect(0, 3, 2, 2, '8a7a44', -1)
      .rect(0, 5, 2, 7, '6a9a4c')
      .lift(1, 0, -1, 1, 12)
      .rect(3, 0, 1, 10, '64a850', 0.8)
      .rect(4, 0, 1, 10, '64a850', -1);
    return t.rect(6, 3, 4, 2, '7a8a48');
  });

  // Vines and things that hang or climb.
  add('block/vine', (r) => vine(r, '767676', { strands: [1, 4, 7, 10, 13], leafy: 0.5 }));
  add('block/cave_vines_plant', (r) => vine(r, '586a28', { strands: [4, 8, 12], leafy: 0.8, size: 3 }));
  add('block/cave_vines_plant_lit', (r) => berries(vine(r, '586a28', { strands: [4, 8, 12], leafy: 0.8, size: 3 })));
  add('block/cave_vines', (r) => vine(r, '5a6d29', { strands: [4, 8, 12], leafy: 0.85, size: 3, to: 14 }));
  add('block/cave_vines_lit', (r) => berries(vine(r, '5a6d29', { strands: [4, 8, 12], leafy: 0.85, size: 3, to: 14 })));
  function berries(t) {
    for (const [x, y] of [
      [3, 5],
      [10, 3],
      [7, 10],
      [12, 11],
    ])
      shape(t, ['##', '##', '##'], { '#': 'e8a23a' }, x, y);
    return t;
  }
  add('block/weeping_vines', (r) =>
    vine(r, '8e1410', { strands: [5, 9], leafy: 0.25, stalk: '6e0c0a', size: 1, to: 13 }),
  );
  add('block/weeping_vines_plant', (r) =>
    vine(r, '8e1410', { strands: [3, 7, 11], leafy: 0.7, stalk: '6e0c0a', size: 2 }),
  );
  add('block/twisting_vines_plant', (r) => twist(r, 0));
  add('block/twisting_vines', (r) => twist(r, 4));
  function twist(_r, from) {
    const t = blank();
    for (const [p, w] of [
      [0, 3],
      [Math.PI, 3.4],
    ])
      for (let y = from; y < 16; y++) {
        const x = Math.round(7.5 + Math.sin((y / 16) * Math.PI * 2 + p) * w);
        t.dot(x, y, '158f7f', p ? -0.6 : 1).dot(x + 1, y, '158f7f', -1.2);
        if (y % 4 === 1) t.dot(x + (p ? -1 : 2), y, '158f7f', 1.4).dot(x + (p ? -2 : 3), y - 1, '158f7f', 1.8);
      }
    return t;
  }
  add('block/hanging_roots', (r) => {
    const t = blank();
    for (const x of [2, 4, 7, 9, 11, 13])
      blade(t, x, 10 + (x % 3), 11 + (x % 3), r.pick([-1, 0, 1]), 'a1735c', { dark: 1.2, tip: -1.2, wide: 0.3 });
    return t.lift(0, 0, -0.5, 16, 1);
  });
  add('block/glow_lichen', (r) => {
    const t = blank();
    const a = noise(r, 16, 16, 5, 5);
    t.each((x, y, i) => Math.abs(a[i]) > 0.62 && t.dot(x, y, '70847b', -1.6));
    for (const [x, y] of [
      [2, 2],
      [9, 1],
      [13, 5],
      [5, 6],
      [10, 9],
      [1, 10],
      [6, 13],
      [13, 13],
    ])
      shape(
        t,
        r.pick(['.##.|####|####|.##.', '.###|####|.##.', '.##|###|##.']).split('|'),
        { '#': '70847b' },
        x - 1,
        y - 1,
      )
        .dot(x, y, 'a9c4b0', 1)
        .dot(x + 1, y, 'a9c4b0', 0);
    return t;
  });
  add('block/kelp_plant', (r) => kelp(r, 0));
  add('block/kelp', (r) => kelp(r, 5));
  function kelp(_r, from) {
    const t = blank();
    for (let y = from; y < 16; y++) t.dot(7, y, '588a2c', -0.4).dot(8, y, '588a2c', -1.6);
    for (let y = from + 1; y < 16; y += 4) {
      for (let k = 1; k < 5; k++)
        t.dot(7 - k, y + 1 - Math.floor(k / 2), '5f9230', 1.2).dot(7 - k, y + 2 - Math.floor(k / 2), '5f9230', -0.6);
      for (let k = 1; k < 5; k++)
        t.dot(8 + k, y + 3 - Math.floor(k / 2), '5f9230', 0.8).dot(8 + k, y + 4 - Math.floor(k / 2), '5f9230', -1);
    }
    return t;
  }
  add('block/seagrass', (r) => weeds(r, '34800c', 5, [7, 13]));
  add('block/tall_seagrass_bottom', (r) => weeds(r, '2f7806', 8, [16, 18]));
  add('block/tall_seagrass_top', (r) => weeds(r, '3a8a0e', 6, [6, 14]));
  function weeds(r, c, n, h) {
    const t = blank();
    for (let k = 0; k < n; k++) {
      const x = Math.round(1 + (k * 13) / (n - 1));
      const tall = r.int(...h);
      for (let y = 0; y < tall; y++)
        t.dot(x + Math.round(Math.sin(y * 0.7 + k) * 0.8), 15 - y, c, -1 + (y / tall) * 2.4).dot(
          x + 1 + Math.round(Math.sin(y * 0.7 + k) * 0.8),
          15 - y,
          c,
          y < tall - 2 ? -1.4 + y / tall : 1,
        );
    }
    return t;
  }
  add('block/sugar_cane', (_r) => {
    const t = blank();
    for (const [x, w] of [
      [1, 2],
      [5, 3],
      [9, 2],
      [12, 3],
    ])
      for (let y = 0; y < 16; y++)
        for (let k = 0; k < w; k++)
          t.dot(
            x + k,
            y,
            '95c165',
            (k === 0 ? 1.4 : k === w - 1 ? -1.6 : 0) + ((y + x) % 6 === 0 ? -2 : (y + x) % 6 === 1 ? 1 : 0),
          );
    for (const [x, y, d] of [
      [4, 4, -1],
      [8, 2, 1],
      [11, 9, -1],
      [15, 6, 1],
      [4, 12, -1],
    ])
      leaf(t, x, y, d, 3, '8ab858');
    return t;
  });
  add('block/lily_pad', () => {
    const t = blank();
    return t.each((x, y) => {
      const [dx, dy] = [x - 7.5, y - 7.5];
      const d = Math.hypot(dx, dy);
      const a = Math.atan2(dy, dx);
      if (d < 7.6 && !(a > -0.95 && a < -0.35 && d > 1))
        t.dot(x, y, '868686', (d > 6.4 ? 1.2 : 0) + (Math.sin(a * 5) > 0.8 ? -1.6 : 0) + (dx + dy < -2 ? 0.6 : 0));
    });
  });
  add('block/frogspawn', (_r) => {
    const t = blank();
    for (const [x, y] of [
      [2, 3],
      [7, 2],
      [11, 5],
      [4, 8],
      [9, 9],
      [2, 12],
      [12, 12],
      [7, 13],
    ])
      shape(t, ['.##.', '#oo#', '#oo#', '.##.'], { '#': ['8d8d92', 0, 170], o: ['3a2c24', 0, 230] }, x - 1, y - 1);
    return t;
  });
  add('block/spore_blossom', () => {
    const t = blank();
    for (let y = 0; y < 14; y++) {
      const w = [2, 4, 5, 6, 7, 7, 7, 6, 6, 5, 4, 3, 2, 1][y];
      for (let x = -w; x < w; x++)
        t.dot(
          8 + x,
          1 + y,
          y < 4 ? 'b24a86' : 'd46aa6',
          (Math.abs(x) < 1 ? -1.4 : x < 0 ? 0.8 : -0.2) + (y > 10 ? 1 : 0) + (Math.abs(x) % 3 === 2 ? -0.6 : 0),
        );
    }
    return t;
  });
  add('block/spore_blossom_base', (r) => {
    const t = leaves(r, '718e32', { gaps: 0.05, size: 3 });
    t.settle = false;
    return t.each(
      (x, y) => Math.hypot(x - 7.5, y - 7.5) > 6.4 + Math.sin(Math.atan2(y - 7.5, x - 7.5) * 5) * 1.6 && t.clear(x, y),
    );
  });

  // Dripleaf, azalea, bamboo, cactus, chorus.
  add('block/big_dripleaf_top', (r) => {
    const t = new Tile().fill('708e34');
    t.each((x, y, i) => {
      const d = Math.abs(x - 7.5);
      t.tone[i] += d < 1 ? -1.6 : (Math.floor(d * 0.8) + y) % 4 === 0 ? -1.2 : 0.4;
      const e = Math.min(x, y, 15 - x, 15 - y);
      if (e === 0) t.lift(x, y, 1.2);
    });
    for (const [x, y, w, h] of [
      [0, 0, 2, 1],
      [14, 0, 2, 1],
      [0, 1, 1, 1],
      [15, 1, 1, 1],
      [0, 15, 3, 1],
      [13, 15, 3, 1],
      [0, 14, 2, 1],
      [14, 14, 2, 1],
      [0, 13, 1, 1],
      [15, 13, 1, 1],
      [0, 2, 1, 2],
      [15, 2, 1, 2],
    ])
      t.clear(x, y, w, h);
    return mottle(t, r, { by: 0.3 });
  });
  add('block/big_dripleaf_tip', () => {
    const t = blank();
    for (let x = 1; x < 15; x++)
      for (let y = 0; y < 3 - (Math.abs(x - 7.5) > 5 ? 1 : 0) + (x % 5 === 2 ? 1 : 0); y++)
        t.dot(x, y, '627d30', 1 - y * 0.8);
    return t;
  });
  add('block/big_dripleaf_side', () => blank().rect(6, 0, 4, 1, '4b622c'));
  add('block/big_dripleaf_stem', (r) => {
    const t = fibres(r, '5b732e').clear(0, 0, 5, 16).clear(11, 0, 5, 16);
    return t.lift(5, 0, 1.4, 1, 16).lift(10, 0, -1.8, 1, 16);
  });
  add('block/small_dripleaf_top', (_r) => {
    const t = blank();
    return t.each(
      (x, y) => x < 8 && y < 8 && t.dot(x, y, '5f782e', (x === y ? -1.4 : 0.4) + (x === 0 || y === 0 ? 1.2 : 0)),
    );
  });
  add('block/small_dripleaf_side', () => blank().rect(0, 0, 8, 1, '6c8031'));
  for (const s of ['top', 'bottom'])
    add(`block/small_dripleaf_stem_${s}`, () =>
      leaf(leaf(stem(blank(), 7, 0, 15, '60792d', 2), 6, 6, -1, 2, '60792d'), 9, 11, 1, 3, '60792d'),
    );
  const bloom = (t, r, n, box = [0, 0, 16, 16]) => {
    for (let k = 0; k < n; k++) {
      const [x, y] = [box[0] + r.int(1, box[2] - 3), box[1] + r.int(1, box[3] - 3)];
      t.art(['.#.', '#o#', '.#.'], { '#': ['c478c4', 0.6], o: 'e8c4e4' }, x, y);
    }
    return t;
  };
  for (const [p, n] of [
    ['', 0],
    ['flowering_', 4],
  ]) {
    add(`block/${p}azalea_top`, (r) => bloom(leaves(r, '677e30', { gaps: 0, size: 3 }), r, n));
    add(`block/${p}azalea_side`, (r) => {
      const t = leaves(r, '5f7730', { gaps: 0.08, size: 3 });
      t.settle = false;
      const b = bloom(t, r, n, [0, 0, 16, 10]);
      return b.each((x, y) => y > 8 + ((x * 7) % 4) && b.clear(x, y));
    });
    add(`block/potted_${p}azalea_bush_top`, (r) =>
      bloom(leaves(r, '677d31', { gaps: 0, size: 2 }), r, n, [4, 4, 8, 8])
        .clear(0, 0, 16, 4)
        .clear(0, 12, 16, 4)
        .clear(0, 4, 4, 8)
        .clear(12, 4, 4, 8),
    );
    add(`block/potted_${p}azalea_bush_side`, (r) => {
      const t = bloom(leaves(r, '617830', { gaps: 0.05, size: 2 }), r, n, [4, 5, 8, 7]);
      return t.each((x, y) => (x < 4 || x > 11 || y < 5 || y > 10 + ((x * 3) % 3)) && t.clear(x, y));
    });
    add(`block/potted_${p}azalea_bush_plant`, (r) => bushy(r, 11, p ? 2 : 0));
  }
  add('block/azalea_plant', (r) => bushy(r, 15, 0));
  function bushy(r, h, n) {
    const t = leaves(r, '5c6e2c', { gaps: 0.05, size: 2 });
    t.settle = false;
    t.each((x, y) => (y < 16 - h || Math.abs(x - 7.5) > 7.5 - Math.max(0, y - 9) * 1.1) && t.clear(x, y));
    stem(t, 7, 10, 15, '6b5734', 2);
    return bloom(t, r, n, [4, 5, 8, 6]);
  }
  add('block/bamboo_stalk', (r) => {
    const t = fibres(r, '5f9018', { by: 0.6 });
    for (const x of [3, 6]) t.lift(x, 0, 1.2, 1, 16).lift(x + 2 - (x === 6 ? 1 : 0), 0, -1.4, 1, 16);
    for (const y of [4, 10]) t.lift(0, y, -2.4, 12, 1).lift(0, y + 1, 1.4, 12, 1);
    t.rect(12, 0, 4, 8, 'a9b456')
      .bevel(13, 0, 3, 3, 1, -1.4)
      .bevel(13, 4, 3, 3, 1, -1.4)
      .lift(14, 1, -1.8)
      .lift(14, 5, -1.8);
    return t;
  });
  add('block/bamboo_stage0', (r) => tuft(r, '685f28', { n: 4, h: [6, 12], spread: 2, lean: 1, wide: 1 }));
  const bleaves = (_r, list) => {
    const t = blank();
    for (const [x, y, d, l] of list) leaf(leaf(t, x, y, d, l, '4d7d1e', 1.2), x, y + 1, d, l - 1, '4d7d1e', 0.2);
    return t;
  };
  add('block/bamboo_singleleaf', (r) =>
    bleaves(r, [
      [9, 9, 1, 5],
      [9, 9, -1, 3],
    ]),
  );
  add('block/bamboo_small_leaves', (r) =>
    bleaves(r, [
      [7, 4, -1, 6],
      [8, 6, 1, 7],
      [7, 10, -1, 7],
      [8, 12, 1, 6],
      [7, 15, -1, 5],
    ]),
  );
  add('block/bamboo_large_leaves', (r) =>
    bleaves(r, [
      [7, 3, -1, 6],
      [8, 2, 1, 7],
      [6, 6, -1, 7],
      [9, 6, 1, 7],
      [7, 9, -1, 8],
      [8, 10, 1, 8],
      [6, 13, -1, 7],
      [9, 13, 1, 6],
      [7, 15, 1, 5],
    ]),
  );
  add('block/cactus_side', (r) => {
    const t = fibres(r, '5a832e', { by: 0.4 });
    for (const x of [2, 5, 8, 11, 14]) t.lift(x, 0, -2.2, 1, 16).lift(x - 1, 0, 1, 1, 16);
    for (const [x, y] of [
      [3, 1],
      [9, 3],
      [12, 8],
      [6, 7],
      [3, 11],
      [9, 13],
    ])
      t.dot(x, y, 'd8dcae', 1).dot(x + 1, y + 1, '3f5c24', -1);
    for (let y = 0; y < 16; y++) for (const x of [0, 15]) if ((y + x) % 4 !== 1) t.clear(x, y);
    return t;
  });
  const capped = (c, mid) => (_r) => {
    const t = new Tile().rect(1, 1, 14, 14, c).bevel(1, 1, 14, 14, 1.4, -1.6);
    t.each((x, y) => {
      const a = Math.atan2(y - 7.5, x - 7.5);
      const d = Math.hypot(x - 7.5, y - 7.5);
      if (t.solid(x, y) && d > 2) t.lift(x, y, Math.sin(a * 10) > 0.4 ? -1 : 0.4);
    });
    return t.rect(6, 6, 4, 4, mid, 0.5);
  };
  add('block/cactus_top', capped('57802c', '86a556'));
  add('block/cactus_bottom', capped('8faa56', 'b7c884'));
  add('block/chorus_plant', (r) => cobbles(r, '5f3b5f', { n: 20, gap: -1.6, dome: 0.8, stretch: 0.7 }));
  // A four-petaled flower on a knobbly stem.
  const chorus = (stalk, petal) => (r) => {
    const t = cobbles(r, stalk, { n: 12, gap: -1.6 });
    return t.each((x, y) => {
      const [u, v] = [x - 7.5, y - 7.5];
      const d = Math.min(Math.hypot(Math.abs(u) - 3.8, v), Math.hypot(u, Math.abs(v) - 3.8));
      if (Math.hypot(u, v) < 1.5) t.dot(x, y, stalk, -1);
      else if (d < 2.8) t.dot(x, y, petal, d > 2.1 ? -1 : u + v < 0 ? 1 : 0);
    });
  };
  add('block/chorus_flower', chorus('80608a', 'dcc6de'));
  add('block/chorus_flower_dead', chorus('5d395b', '84627f'));

  // Fungi.
  add('block/red_mushroom', (r) => mushroom(r, 'd9281f', { spots: 'e8a8a0', y: 9, wide: 8 }));
  add('block/brown_mushroom', (r) => mushroom(r, '95694a', { wide: 8, y: 10 }));
  const fungus = (cap, stalk, spot, y) => () => {
    const t = blank()
      .rect(7, y + 4, 2, 12 - y, stalk)
      .lift(8, y + 4, -1.6, 1, 12 - y);
    const dome = ['...####...', '..######..', '.########.', '##########', '##.####.##', '#........#'];
    return shape(t, dome, { '#': cap }, 3, y)
      .rect(5, y + 2, 2, 1, spot)
      .rect(9, y + 1, 1, 2, spot)
      .dot(11, y + 3, spot)
      .dot(7, y + 3, spot, -1);
  };
  add('block/crimson_fungus', fungus('9a2a1e', '7a2a30', 'e0862c', 5));
  add('block/warped_fungus', fungus('259088', '6a4448', 'e0862c', 4));
  add('block/red_mushroom_block', (r) => {
    const t = mottle(new Tile().fill('c72e2b'), r, { by: 0.4 });
    for (const [x, y, s] of [
      [2, 2, 3],
      [10, 4, 3],
      [5, 9, 3],
      [12, 12, 2],
    ])
      t.rect(x, y, s, s, 'e2c9c2').bevel(x, y, s, s, 0.6, -0.8);
    return t;
  });
  add('block/brown_mushroom_block', (r) =>
    strokes(mottle(new Tile().fill('957051'), r, { by: 0.5 }), r, { n: 8, len: [2, 3], by: -0.8 }),
  );
  add('block/mushroom_stem', (r) => fibres(r, 'cbc5ba', { by: 0.6 }));
  add('block/mushroom_block_inside', (r) => {
    const t = mottle(new Tile().fill('caaa78'), r, { by: 0.4 });
    for (let k = 0; k < 26; k++) t.lift(r.int(0, 15), r.int(0, 15), -1.6);
    return t;
  });
  const shelf = (w) => (r) => {
    const t = new Tile(32).fill('b4733f');
    mottle(t, r, { by: 0.5, fx: 8, fy: 8 });
    t.each((x, y, i) => {
      if (x < w) t.tone[i] += (x + Math.floor(y / 2)) % 4 === 0 ? -1 : 0.3;
    });
    return w === 10 ? t.rect(10, 4, 20, 8, 'e0b078') : t.rect(14, 6, 18, 8, 'e0b078').rect(8, 24, 8, 4, 'e0b078');
  };
  add('block/shelf_mushroom_stage0', shelf(10));
  add('block/shelf_mushroom_stage1', shelf(14));
  add('block/shelf_mushroom_particle', (r) => mottle(new Tile().fill('cd9759'), r));
  add('block/nether_sprouts', (r) => tuft(r, '16998a', { n: 7, h: [2, 6], spread: 6.5, lean: 1, wide: 0.3 }));
  for (const [n, c] of [
    ['crimson', '84102e'],
    ['warped', '158b7d'],
  ]) {
    add(`block/${n}_roots`, (r) => tuft(r, c, { n: 10, h: [6, 14], spread: 5, lean: 5, wide: 0.5 }));
    add(`block/${n}_roots_pot`, (r) => tuft(r, c, { n: 7, h: [6, 12], spread: 2.4, lean: 4, wide: 0.5 }));
  }

  // Corals and the sea floor.
  for (const [n, [c, o, ribs, bend]] of Object.entries(CORALS))
    for (const [p, color] of [
      ['', c],
      ['dead_', '847c78'],
    ]) {
      add(`block/${p}${n}_coral`, (r) => branches(r, color, o));
      add(`block/${p}${n}_coral_fan`, (r) => fan(r, color, ribs, bend));
      add(`block/${p}${n}_coral_block`, (r) => {
        if (n === 'tube') return cobbles(r, color, { n: 16, gap: -1.6, dome: -1 });
        if (n === 'brain') {
          const t = new Tile().fill(color);
          const a = noise(r, 16, 16, 4, 4);
          return t.each((x, y, i) => t.lift(x, y, Math.sin((x + y) * 0.6 + a[i] * 5) > 0.1 ? 0.8 : -1.4));
        }
        if (n === 'bubble') return cobbles(r, color, { n: 14, gap: -1.4, dome: 1.2, stretch: 1 });
        if (n === 'fire') return leaves(r, color, { gaps: 0, size: 1, n: 100, dark: -2, light: 2 });
        return strokes(mottle(new Tile().fill(color), r, { by: 0.4 }), r, {
          n: 16,
          len: [2, 4],
          by: -1.4,
          lit: 1,
          down: true,
        });
      });
    }
  add('block/sea_pickle', (r) => {
    const t = mottle(new Tile().fill('5b6229'), r, { by: 0.4 })
      .clear(0, 0, 1, 5)
      .clear(3, 0, 1, 5)
      .clear(12, 0, 1, 5)
      .clear(15, 0, 1, 5)
      .clear(0, 12, 16, 4);
    for (const x of [0, 4, 8, 12])
      t.lift(x, 5, 1.2, 1, 7)
        .lift(x + 3, 5, -1.4, 1, 7)
        .lift(x, 5, 1, 4, 1);
    t.rect(4, 1, 4, 4, '7a8236').rect(5, 2, 2, 2, 'd8d8a0', 1);
    for (const x of [1, 13]) t.rect(x, 0, 2, 5, 'a8c078', 0.5).clear(x, 0, 1, 2);
    return t;
  });

  // Crystals.
  const A = 'a37ecf';
  add('block/small_amethyst_bud', () =>
    crystals('8f6acb', [
      [4, 3, 2, -1],
      [7, 5, 2, 0],
      [10, 3, 2, 1],
    ]),
  );
  add('block/medium_amethyst_bud', () =>
    crystals(A, [
      [3, 4, 2, -1],
      [6, 7, 3, 0],
      [10, 5, 3, 1],
    ]),
  );
  add('block/large_amethyst_bud', () =>
    crystals(A, [
      [2, 5, 2, -2],
      [5, 10, 3, -1],
      [8, 9, 3, 1],
      [11, 6, 3, 2],
    ]),
  );
  add('block/amethyst_cluster', () =>
    crystals(A, [
      [1, 7, 3, -1],
      [12, 8, 3, 1],
      [3, 11, 3, -1],
      [9, 12, 3, 1],
      [6, 15, 4, 0],
    ]),
  );

  // Melons, pumpkins, and bees.
  const ribs = (r, c, dark) => {
    const t = mottle(new Tile().fill(c), r, { by: 0.4, fx: 4, fy: 3 });
    for (const x of [0, 4, 8, 12])
      t.lift(x, 0, -2.4, 1, 16)
        .lift(x + 1, 0, 1.2, 1, 16)
        .lift(x + 3, 0, dark, 1, 16);
    return t.lift(0, 0, 0.8, 16, 1).lift(0, 15, -1.4, 16, 1);
  };
  const crown = (r, c, stalk) => {
    const t = mottle(new Tile().fill(c), r, { by: 0.4 });
    t.each((x, y, i) => {
      const a = Math.atan2(y - 7.5, x - 7.5);
      if (Math.hypot(x - 7.5, y - 7.5) > 2)
        t.tone[i] += Math.sin(a * 8) > 0.5 ? -1.6 : Math.sin(a * 8) < -0.6 ? 0.8 : 0;
    });
    return t.rect(6, 6, 4, 4, stalk).bevel(6, 6, 4, 4, 1.4, -1.6);
  };
  add('block/pumpkin_side', (r) => ribs(r, 'c47419', -0.8));
  add('block/pumpkin_top', (r) => crown(r, 'c8791a', '7a8a34'));
  add('block/melon_top', (r) => crown(r, '71931f', '95a53c'));
  add('block/melon_side', (r) => {
    const t = ribs(r, '73931f', -0.6);
    for (const x of [2, 6, 10, 14])
      for (let y = 0; y < 16; y++) if ((y * 5 + x) % 7 < 4) t.dot(x + (y % 5 === 0 ? 1 : 0), y, '9aae34', 0.5);
    return t;
  });
  const FACE = rows(`
    ................
    ................
    ..##........##..
    ..###......###..
    ..####....####..
    ...###....###...
    ................
    .......##.......
    ......####......
    ................
    .##.#......#.##.
    .###.##..##.###.
    ..############..
    ...##..##..##...
    ................
    ................`);
  const face = (r, lit) => {
    const t = ribs(r, 'c47419', -0.8);
    return t.each((x, y) => {
      if (FACE[y][x] !== '#') return;
      const top = FACE[y - 1]?.[x] !== '#';
      if (lit) t.dot(x, y, y > 9 || (x + y) % 3 ? 'fbe04a' : 'fff3a0', top ? -2 : 0.8);
      else t.dot(x, y, '4a2408', top ? -1.6 : 0.6);
    });
  };
  add('block/carved_pumpkin', (r) => face(r, false));
  add('block/jack_o_lantern', (r) => face(r, true));
  const nest = (r, c = 'c4974d') => {
    const t = mottle(new Tile().fill(c), r, { by: 0.4, fx: 3, fy: 6 });
    for (const y of [0, 4, 8, 12]) t.lift(0, y, -1.8, 16, 1).lift(0, y + 1, 1, 16, 1);
    return strokes(t, r, { n: 8, len: [2, 4], by: -1 });
  };
  const hole = (t, honey) => {
    t.rect(4, 6, 8, 4, '3a2a16', -0.5).rect(5, 5, 6, 1, '3a2a16', -1.4).lift(4, 10, 1.2, 8, 1);
    if (honey)
      t.rect(4, 8, 8, 2, 'f3a91f', 0.5)
        .rect(5, 10, 2, 4, 'f3a91f')
        .rect(9, 10, 1, 3, 'f3a91f')
        .rect(5, 13, 1, 2, 'f7c34a');
    return t;
  };
  add('block/bee_nest_side', (r) => nest(r));
  add('block/bee_nest_front', (r) => hole(nest(r, 'c4974d'), 0));
  add('block/bee_nest_front_honey', (r) => hole(nest(r, 'c4974d'), 1));
  add('block/bee_nest_top', (r) => {
    const t = mottle(new Tile().fill('caa04b'), r, { by: 0.3 });
    return t.each((x, y, i) => {
      const row = Math.floor(y / 4);
      const [u, v] = [(x + (row % 2) * 3) % 6, y % 4]; // straw laid over comb
      t.tone[i] += u === 0 || (v === 0 && u < 4) || (v === 3 && u > 3) ? -1.8 : v === 1 ? 0.9 : 0;
    });
  });
  add('block/bee_nest_bottom', (r) => cobbles(r, 'a17f58', { n: 14, gap: -1.6, dome: -0.8 }));
  add('block/beehive_side', (r) => planks(r, '9e7f4d').lift(0, 0, 0.8, 1, 16));
  add('block/beehive_end', (r) => planks(r, 'b5925a').bevel(0, 0, 16, 16, 1, -1.8));
  add('block/beehive_front', (r) => hive(r, 0));
  add('block/beehive_front_honey', (r) => hive(r, 1));
  function hive(r, honey) {
    const t = planks(r, 'a5854f');
    t.rect(3, 9, 10, 2, '2e2112').lift(3, 11, 1.4, 10, 1);
    if (honey)
      t.rect(3, 10, 10, 1, 'f3a91f')
        .rect(4, 11, 2, 3, 'f3a91f')
        .rect(9, 11, 2, 2, 'f7c34a')
        .rect(4, 14, 1, 1, 'f7c34a');
    return t;
  }
}
