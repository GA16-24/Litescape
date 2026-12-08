// Everything made of wood, in every wood.
import { mix, Tile } from './paint.mjs';
import { bark, fibres, knit, leaves, mottle, planks, rings, strokes } from './surfaces.mjs';

const IRON = '6f6e72';
const BRASS = 'c9a24a';

/** plank: boards. bark: the log's side. core: the stripped log. leafs: doors and trapdoors, when they're another shade.
  look: how hard the tones are. */
export const WOODS = {
  oak: { plank: 'a3834f', leafs: '8e7040', bark: '6d5434', core: 'b09057', top: '9b7e4b', door: 'panes', trap: 'four' },
  spruce: { plank: '745632', bark: '3c2713', core: '755b36', top: '6f5432', door: 'straps', trap: 'boards' },
  birch: {
    plank: 'c1af7a',
    leafs: 'd2c69d',
    bark: 'd9d7d1',
    core: 'c4b077',
    top: 'bfad77',
    door: 'arch',
    trap: 'panel',
  },
  jungle: { plank: 'a07450', bark: '55441c', core: 'ab8556', top: 'a17850', door: 'slats', trap: 'grid' },
  acacia: { plank: 'a85b34', bark: '686159', core: 'ae5e3c', top: 'a65d37', door: 'nine', trap: 'nine' },
  dark_oak: { plank: '432c16', bark: '3c2f1b', core: '493925', top: '442d18', door: 'small', trap: 'cross' },
  mangrove: { plank: '763732', bark: '54432a', core: '783731', top: '6f2f2b', door: 'tall', trap: 'bars' },
  cherry: { plank: 'e2b4ae', bark: '38222d', core: 'd79296', top: 'd9a29c', door: 'round', trap: 'flower' },
  crimson: {
    plank: '653248',
    bark: '5c1b20',
    core: '893a5a',
    top: '793852',
    door: 'fangs',
    trap: 'fangs',
    log: 'stem',
  },
  warped: {
    plank: '2c6a64',
    bark: '3b3c4f',
    core: '3b9793',
    top: '35807b',
    door: 'spiral',
    trap: 'spiral',
    log: 'stem',
  },
  pale_oak: {
    plank: 'e4dad7',
    leafs: 'd2c9c7',
    bark: '584f4c',
    core: 'ebe1de',
    top: 'e4dbd9',
    door: 'diamond',
    trap: 'panel',
  },
  poplar: { plank: '968a80', bark: '4f3e2d', core: 'a5998d', top: '968a80', door: 'gothic', trap: 'four' },
};
const BAMBOO = { plank: 'c1ad52', core: 'c1ad52', stalk: '7f903c' };

function bark_(roll, name, w) {
  if (name === 'birch') {
    const t = new Tile().fill(w.bark);
    mottle(t, roll, { by: 0.35, fx: 3, fy: 6 });
    strokes(t, roll, { n: 8, len: [2, 4], by: -1 });
    for (const [x, y, l] of [
      [2, 1, 5],
      [11, 3, 3],
      [6, 6, 4],
      [13, 8, 5],
      [0, 11, 4],
      [7, 13, 3],
    ]) {
      for (let k = 0; k < l; k++) t.dot((x + k) % 16, y, '4b4742', roll.pick([-1, 0, 1]));
      t.dot((x + 1) % 16, y + 1, '7d7a74');
      t.lift(x, y - 1, 1, l, 1);
    }
    return t;
  }
  if (name === 'crimson' || name === 'warped') {
    const t = bark(roll, w.bark, { ridges: [5, 4, 4, 3], wander: 2, cracks: 3 });
    const vein = name === 'crimson' ? '9c2734' : '2f8f86';
    for (const x0 of [3, 10]) {
      let x = x0;
      for (let y = 0; y < 16; y++) {
        if (y % 5 !== 4) t.dot((x + 16) % 16, y, vein, y % 3 === 0 ? 1 : -0.5);
        if (y % 4 === 1) x += y < 8 ? 1 : -1;
      }
    }
    return t;
  }
  if (name === 'cherry') {
    const t = bark(roll, w.bark, { ridges: [6, 5, 5], wander: 0, cracks: 0, by: 0.5 });
    for (const [x, y, l] of [
      [2, 4, 5],
      [9, 11, 3],
    ])
      t.lift(x, y, 1.6, l, 1);
    return t;
  }
  if (name === 'acacia') return bark(roll, w.bark, { ridges: [3, 2, 3, 3, 2, 3], wander: 1.6, by: 0.8 });
  if (name === 'jungle') return bark(roll, w.bark, { ridges: [5, 4, 4, 3], cracks: 12, by: 1.1 });
  if (name === 'poplar') return bark(roll, w.bark, { ridges: [4, 4, 4, 4], wander: 2.2, cracks: 5 });
  return bark(roll, w.bark, { by: name === 'spruce' || name === 'dark_oak' ? 0.85 : 1 });
}

/** Panes and panels cut into a door or trapdoor: rectangles of x, y, width, height left see-through. */
const CUTS = {
  panes: [
    [4, 3, 3, 4],
    [9, 3, 3, 4],
    [4, 9, 3, 4],
    [9, 9, 3, 4],
  ],
  arch: [
    [5, 3, 6, 1],
    [4, 4, 8, 4],
    [4, 9, 3, 4],
    [9, 9, 3, 4],
  ],
  slats: [
    [4, 2, 8, 2],
    [4, 6, 8, 2],
    [4, 10, 8, 2],
  ],
  nine: [
    [4, 3, 2, 2],
    [7, 3, 2, 2],
    [10, 3, 2, 2],
    [4, 7, 2, 2],
    [7, 7, 2, 2],
    [10, 7, 2, 2],
    [4, 11, 2, 2],
    [7, 11, 2, 2],
    [10, 11, 2, 2],
  ],
  small: [
    [4, 3, 3, 2],
    [9, 3, 3, 2],
  ],
  tall: [
    [5, 3, 2, 10],
    [9, 3, 2, 10],
  ],
  round: [
    [6, 3, 4, 1],
    [5, 4, 6, 1],
    [4, 5, 3, 2],
    [9, 5, 3, 2],
    [4, 8, 3, 1],
    [9, 8, 3, 1],
    [5, 9, 6, 1],
    [6, 10, 4, 1],
  ],
  fangs: [
    [4, 3, 2, 5],
    [7, 3, 2, 3],
    [10, 3, 2, 5],
    [5, 11, 2, 2],
    [9, 11, 2, 2],
  ],
  spiral: [],
  straps: [],
  diamond: [
    [7, 4, 2, 1],
    [6, 5, 4, 1],
    [5, 6, 6, 2],
    [6, 8, 4, 1],
    [7, 9, 2, 1],
  ],
  gothic: [
    [5, 4, 1, 1],
    [4, 5, 3, 7],
    [10, 4, 1, 1],
    [9, 5, 3, 7],
  ],
  four: [
    [3, 3, 4, 4],
    [9, 3, 4, 4],
    [3, 9, 4, 4],
    [9, 9, 4, 4],
  ],
  grid: [
    [3, 3, 4, 2],
    [9, 3, 4, 2],
    [3, 7, 4, 2],
    [9, 7, 4, 2],
    [3, 11, 4, 2],
    [9, 11, 4, 2],
  ],
  bars: [
    [3, 3, 2, 10],
    [7, 3, 2, 10],
    [11, 3, 2, 10],
  ],
  flower: [
    [7, 3, 2, 3],
    [7, 10, 2, 3],
    [3, 7, 3, 2],
    [10, 7, 3, 2],
  ],
};

/** Cuts holes whose lower and right edges catch the light. */
export function cut(t, holes) {
  for (const [x, y, w, h] of holes) {
    t.clear(x, y, w, h);
    for (let k = 0; k < w; k++) {
      if (t.solid(x + k, y - 1)) t.lift(x + k, y - 1, -1.8);
      if (t.solid(x + k, y + h)) t.lift(x + k, y + h, 1.4);
    }
    for (let k = 0; k < h; k++) {
      if (t.solid(x - 1, y + k)) t.lift(x - 1, y + k, -1.4);
      if (t.solid(x + w, y + k)) t.lift(x + w, y + k, 0.9);
    }
  }
  return t;
}
/** A sunk panel. */
const panel = (t, x, y, w, h) => t.bevel(x, y, w, h, -2, 1.5).lift(x + 1, y + 1, -0.5, w - 2, h - 2);

function doorFace(roll, color) {
  const t = fibres(roll, color, { by: 0.7 });
  return t.lift(0, 0, 1.2, 1, 16).lift(15, 0, -2.2, 1, 16).lift(2, 0, -1.6, 1, 16).lift(13, 0, 0.6, 1, 16);
}

export function doorTop(roll, color, style, metal = IRON) {
  const t = doorFace(roll, color).lift(0, 0, 1.4, 16, 1).lift(3, 1, -1.4, 10, 1);
  if (style === 'straps') {
    for (const x of [5, 8, 11]) t.lift(x, 2, -1.8, 1, 14);
    for (let x = 0; x < 11; x++) t.dot(x, 4, metal, 0.5).dot(x, 5, metal, -1.5);
    t.dot(11, 4, metal).dot(3, 4, metal, 2).dot(8, 4, metal, 2);
  } else if (style === 'spiral') {
    panel(t, 3, 2, 10, 12);
    t.art(['.#####.', '#.....#', '#.###.#', '#.#.#.#', '#...#.#', '.###..#'], { '#': [color, 2] }, 4, 5);
  } else if (style === 'small' || style === 'diamond') {
    if (style === 'small') panel(panel(t, 3, 7, 4, 8), 9, 7, 4, 8);
    else t.lift(3, 12, -1.6, 10, 1).lift(3, 13, 1, 10, 1);
  }
  return cut(t, CUTS[style] || []);
}

export function doorBottom(roll, color, style, metal = BRASS, hinge = IRON) {
  const t = doorFace(roll, color).lift(0, 15, -2, 16, 1).lift(3, 13, -1.4, 10, 1).lift(3, 14, 0.8, 10, 1);
  if (style === 'straps') {
    for (const x of [5, 8, 11]) t.lift(x, 0, -1.8, 1, 16);
    for (let x = 0; x < 11; x++) t.dot(x, 10, hinge, 0.5).dot(x, 11, hinge, -1.5);
    t.dot(11, 10, hinge).dot(3, 10, hinge, 2).dot(8, 10, hinge, 2);
  } else if (style === 'slats' || style === 'nine') {
    for (const y of [3, 6, 9]) t.lift(3, y, -2, 10, 1).lift(3, y + 1, 1.2, 10, 1);
  } else if (style === 'round' || style === 'arch' || style === 'gothic') {
    panel(t, 3, 3, 10, 9);
  } else if (style === 'spiral' || style === 'diamond') {
    panel(t, 3, 1, 10, 5);
    panel(t, 3, 7, 10, 5);
  } else {
    panel(t, 3, 2, 4, 10);
    panel(t, 9, 2, 4, 10);
  }
  return t.dot(12, 1, metal, 1).dot(13, 1, metal, -1).dot(12, 2, metal, -2);
}

export function trapdoor(roll, color, style) {
  const t = planks(roll, color);
  t.lift(0, 0, 0.8, 16, 2).lift(0, 14, -0.4, 16, 2).bevel(0, 0, 16, 16, 1.4, -2);
  if (style === 'panel') panel(panel(t, 2, 2, 5, 12), 9, 2, 5, 12);
  else if (style === 'boards') {
    for (const x of [2, 12])
      for (let y = 0; y < 16; y++) t.dot(x, y, IRON, y % 5 === 2 ? 2 : 0).dot(x + 1, y, IRON, -1.5);
  } else if (style === 'cross') {
    panel(t, 2, 2, 12, 12);
    for (let k = 3; k < 13; k++) t.lift(k, k, 2.4).lift(15 - k, k, 2.4);
  } else if (style === 'spiral') {
    panel(t, 2, 2, 12, 12);
    cut(t, [
      [5, 4, 6, 1],
      [4, 5, 1, 6],
      [5, 11, 5, 1],
      [11, 6, 1, 3],
      [7, 7, 2, 2],
    ]);
  }
  return cut(t, style === 'spiral' ? [] : CUTS[style] || []);
}

/** A sign's sheet: its board's front and back at 24 x 12, and the post beside it. */
function sign(roll, w) {
  const t = new Tile(32);
  const board = signBoard(roll, w.plank, 24, 12);
  t.paste(board, 0, 2).paste(signBoard(roll, w.plank, 24, 12), 0, 16);
  t.rect(0, 0, 24, 2, w.plank, 1).rect(0, 28, 24, 2, w.plank, -2);
  t.rect(24, 2, 2, 12, w.plank, -1).rect(24, 16, 2, 12, w.plank, -1);
  const post = fibres(roll, w.bark, { by: 1 });
  t.paste(post, 28, 0, { w: 4, h: 16 }).paste(post, 28, 16, { w: 4, h: 16 });
  return t;
}

/** A painted board to write on: three planks inside a raised frame, calm in the middle so text stays readable. */
export function signBoard(roll, color, w, h) {
  const t = new Tile(w, h).fill(color);
  for (let y = 1; y < h - 1; y++) {
    const line = (y - 1) % 4;
    t.lift(1, y, line === 3 ? -1.4 : line === 0 ? 0.6 : 0, w - 2, 1);
  }
  strokes(t, roll, { n: 5, len: [3, 6], by: -0.6, box: [2, 2, w - 4, h - 4] });
  return t
    .lift(0, 0, 1, w, 1)
    .lift(0, h - 1, -2, w, 1)
    .lift(0, 1, 0.6, 1, h - 2)
    .lift(w - 1, 1, -1.6, 1, h - 2);
}

/** Two chain links hanging down, in a w x h box. */
function chains(t, x, y, w, h, columns) {
  const link = ['.#', '#.#', '#.#', '.#'];
  for (const c of columns)
    for (let k = 0; k < h; k++)
      [...link[k % 4]].forEach((ch, j) => {
        if (ch === '#' && c + j < w + 1) t.dot(x + c + j - 1, y + k, '565660', j === 2 ? -1.5 : 1 - (k % 4) * 0.5);
      });
}

function hangingSign(roll, w) {
  const t = new Tile(32);
  t.paste(signBoard(roll, w.plank, 14, 10), 2, 16).paste(signBoard(roll, w.plank, 14, 10), 18, 16);
  t.rect(2, 14, 14, 2, w.plank, 1)
    .rect(2, 26, 14, 2, w.plank, -2)
    .rect(0, 16, 2, 10, w.plank, -1)
    .rect(16, 16, 2, 10, w.plank, -1);
  const beam = fibres(roll, w.core);
  t.each((x, y) => {
    if (x < 20 && y < 13 && (x < 16 || (y > 3 && y < 9)))
      t.dot(x, y, w.core, beam.tone[beam.i(y, x)] + (y % 4 === 3 ? -1 : 0));
  });
  t.clear(0, 13, 20, 1);
  // Where one hook holds both chains, they spread out from it.
  for (let k = 0; k < 6; k++)
    for (const x of [24 - Math.floor(k * 0.7), 26 + Math.floor(k * 0.7)])
      t.dot(x, k, '565660', k % 2 ? 1 : -1).dot(x + (x < 25 ? -1 : 1), k, '565660', k % 2 ? -1.5 : 0.5);
  chains(t, 22, 7, 3, 6, [1]);
  chains(t, 28, 8, 3, 4, [1]);
  return t;
}

/** A shelf: its front, its back, and the niche in its four joined-up looks. */
function shelf(roll, w) {
  const t = new Tile(32);
  t.paste(planks(roll, w.core), 0, 0).paste(planks(roll, w.core), 16, 0);
  const niche = (x, y, ends) => {
    t.rect(x, y, 16, 8, mix(w.core, '000000', 0.16));
    t.lift(x, y, -2, 16, 2)
      .lift(x, y + 4, -1, 16, 1)
      .lift(x, y + 7, 1.5, 16, 1);
    if (ends & 1) t.rect(x, y, 1, 8, w.core, -1);
    if (ends & 2) t.rect(x + 15, y, 1, 8, w.core, -1);
  };
  t.bevel(0, 0, 16, 4).bevel(0, 12, 16, 4);
  niche(0, 4, 3);
  [
    [0, 16, 3],
    [16, 16, 2],
    [0, 24, 0],
    [16, 24, 1],
  ].forEach(([x, y, ends]) => {
    niche(x, y, ends);
    for (let k = 0; k < 16; k++) if (k % 4 < 2) t.dot(x + k, y + 7, 'c14a2c', 0.5);
  });
  return t;
}

/** Split canes side by side. */
function canes(roll, color, { wide = 4, knots = 2, contrast = 1 } = {}) {
  const t = new Tile().fill(color);
  t.contrast = contrast;
  for (let x = 0; x < 16; x += wide) {
    t.lift(x, 0, 1.3, 1, 16).lift(x + wide - 1, 0, -2.4, 1, 16);
    if (wide > 3) t.lift(x + 1, 0, 0.5, 1, 16);
    for (let k = 0; k < knots; k++) {
      const y = roll.int(0, 7) + k * 8;
      t.lift(x, y, -1.8, wide - 1, 1).lift(x, y + 1, 1.2, wide - 1, 1);
    }
  }
  return strokes(t, roll, { n: 6, len: [2, 4], by: -0.6, down: true });
}
const turned = (t) => {
  const out = new Tile();
  out.contrast = t.contrast;
  return t.each((x, y, i) => out.dot(y, x, t.inks[t.ink[i]], t.tone[i])) && out;
};

export default function wood(add) {
  for (const [name, w] of Object.entries(WOODS)) {
    const log = w.log || 'log';
    add(`block/${name}_planks`, (r) => planks(r, w.plank));
    add(`block/${name}_${log}`, (r) => bark_(r, name, w));
    add(`block/${name}_${log}_top`, (r) => rings(r, w.top, mix(w.bark, w.top, name === 'birch' ? 0.1 : 0.15)));
    add(`block/stripped_${name}_${log}`, (r) => fibres(r, w.core));
    add(`block/stripped_${name}_${log}_top`, (r) => rings(r, mix(w.core, w.top, 0.6), w.core));
    add(`block/${name}_door_top`, (r) => doorTop(r, w.leafs ?? w.plank, w.door));
    add(`block/${name}_door_bottom`, (r) => doorBottom(r, w.leafs ?? w.plank, w.door));
    add(`block/${name}_trapdoor`, (r) => trapdoor(r, w.leafs ?? w.plank, w.trap));
    add(`block/${name}_sign`, (r) => sign(r, w));
    add(`block/${name}_hanging_sign`, (r) => hangingSign(r, w));
    add(`block/${name}_shelf`, (r) => shelf(r, w));
  }

  add('block/bamboo_planks', (r) => turned(canes(r, BAMBOO.plank)));
  add('block/bamboo_mosaic', (r) => {
    const t = new Tile().fill(BAMBOO.plank);
    const [up, side] = [
      canes(r, BAMBOO.plank, { wide: 4, knots: 0 }),
      turned(canes(r, BAMBOO.plank, { wide: 4, knots: 0 })),
    ];
    t.paste(side, 0, 0, { w: 8, h: 8 })
      .paste(up, 8, 0, { w: 8, h: 8 })
      .paste(up, 0, 8, { w: 8, h: 8 })
      .paste(side, 8, 8, { w: 8, h: 8 });
    return t;
  });
  add('block/bamboo_block', (r) => canes(r, BAMBOO.stalk, { wide: 4, knots: 2 }));
  add('block/stripped_bamboo_block', (r) => canes(r, BAMBOO.core, { wide: 4, knots: 1, contrast: 0.8 }));
  const ends = (r, color, rim) => {
    const t = new Tile().fill(color);
    t.lift(0, 0, -2, 16, 16);
    for (const [row, y] of [1, 6, 11].entries())
      for (let x = row % 2 ? -2 : 1; x < 16; x += 5)
        t.lift(x + 1, y, 2.6, 2, 4)
          .lift(x, y + 1, 2.6, 1, 2)
          .lift(x + 3, y + 1, 1.6, 1, 2)
          .lift(x + 1, y + 1, -3.4, 2, 2);
    for (let k = 0; k < 5; k++) t.dot(r.int(0, 15), r.pick([0, 5, 10, 15]), rim, 1);
    return t;
  };
  add('block/bamboo_block_top', (r) => ends(r, '8f8f40', BAMBOO.stalk));
  add('block/stripped_bamboo_block_top', (r) => ends(r, 'b29f4b', BAMBOO.core));
  const bamboo = { plank: BAMBOO.plank, bark: 'b8a34a', core: BAMBOO.plank };
  add('block/bamboo_door_top', (r) => doorTop(r, bamboo.plank, 'slats'));
  add('block/bamboo_door_bottom', (r) => doorBottom(r, bamboo.plank, 'slats'));
  add('block/bamboo_trapdoor', (r) => trapdoor(r, bamboo.plank, 'grid'));
  add('block/bamboo_sign', (r) => sign(r, bamboo));
  add('block/bamboo_hanging_sign', (r) => hangingSign(r, bamboo));
  add('block/bamboo_shelf', (r) => shelf(r, bamboo));
  add('block/bamboo_fence', (r) => {
    const t = canes(r, 'cfba59', { wide: 4, knots: 2 });
    return t.lift(4, 4, -0.5, 9, 3).clear(8, 0, 8, 4).clear(4, 7, 9, 9).clear(15, 4, 1, 12);
  });
  add('block/bamboo_fence_gate', (r) =>
    canes(r, 'ceba58', { wide: 2, knots: 1 }).lift(2, 1, 0.5, 12, 2).clear(2, 14, 12, 2).clear(2, 0, 12, 1),
  );
  add('block/bamboo_fence_particle', (r) => canes(r, 'cfba56'));
  add('block/bamboo_fence_gate_particle', (r) => canes(r, 'cfba56'));

  // Grey ones are colored by the biome.
  const leaf = {
    oak: { color: '909090', gaps: 0.33 },
    spruce: { color: '7e7e7e', gaps: 0.38, size: 4 },
    birch: { color: '838383', gaps: 0.44, size: 1 },
    jungle: { color: '9c9a91', gaps: 0.3, size: 3 },
    acacia: { color: '959595', gaps: 0.42, size: 2 },
    dark_oak: { color: '979797', gaps: 0.3, size: 3 },
    mangrove: { color: '828282', gaps: 0.17, size: 3 },
    azalea: { color: '5b742e', gaps: 0.23, size: 2 },
    pale_oak: { color: '757a74', gaps: 0.19, size: 2 },
    red_poplar: { color: '9b2e29', gaps: 0.29, size: 2 },
    orange_poplar: { color: 'bc5819', gaps: 0.29, size: 2 },
    yellow_poplar: { color: 'd7872a', gaps: 0.29, size: 2 },
  };
  for (const [name, { color, ...how }] of Object.entries(leaf))
    add(`block/${name}_leaves`, (r) => leaves(r, color, how));
  add('block/cherry_leaves', (r) => {
    const t = leaves(r, 'efb3cf', { gaps: 0.16, size: 2, n: 50, dark: -2, light: 1 });
    t.each((x, y, i) => t.ink[i] && t.tone[i] < -1.9 && t.dot(x, y, 'd995ba', 0));
    for (const [x, y] of [
      [2, 1],
      [10, 3],
      [6, 7],
      [13, 9],
      [3, 12],
      [10, 13],
    ])
      t.rect(x, y, 2, 2, 'ffe6f0')
        .dot(x + 1, y + 1, 'f3bdd3')
        .dot(x - 1, y + 2, '8a9a50')
        .dot(x - 2, y + 2, '8a9a50', -1);
    return t;
  });
  add('block/flowering_azalea_leaves', (r) => {
    const t = leaves(r, leaf.azalea.color, { gaps: 0.2 });
    for (const [x, y] of [
      [2, 2],
      [9, 4],
      [5, 9],
      [12, 11],
      [1, 13],
    ])
      t.dot(x, y, 'cf6fd2', 1)
        .dot(x + 1, y, 'cf6fd2')
        .dot(x, y + 1, 'cf6fd2', -0.5)
        .dot(x + 1, y + 1, 'e9b6e6', 1);
    return t;
  });
  add('block/leaf_litter', (r) => leaves(r, 'ababab', { gaps: 0.54, size: 3, n: 16, dark: -1.5, light: 1 }));
  add('block/hay_block_side', (r) => {
    const t = fibres(r, 'aa8f2b', { by: 1.5 });
    for (const y of [3, 11]) {
      t.rect(0, y, 16, 2, '9a6a26');
      t.each((x, k) => k === y && t.lift(x, k, x % 3 ? 0.8 : -0.6));
      t.lift(0, y + 2, -1.6, 16, 1);
    }
    return t;
  });
  add('block/hay_block_top', (r) => {
    const t = rings(r, 'a68b1c', null);
    t.each((x, y) => t.lift(x, y, r.pick([-1.4, -0.6, 0, 0.6, 1.4])));
    return t.bevel(0, 0, 16, 16, 1, -2);
  });
  add('block/scaffolding_side', (r) =>
    cut(turned(canes(r, 'c1aa51', { wide: 2, knots: 0 })).lift(0, 0, 0.5, 2, 16), [[2, 4, 12, 12]]),
  );
  add('block/scaffolding_bottom', (r) => cut(canes(r, 'c2ad52', { wide: 2, knots: 1 }), [[2, 2, 12, 12]]));
  add('block/scaffolding_top', (r) => {
    const t = canes(r, 'c2ad52', { wide: 2, knots: 1 });
    const mat = knit(r, '9f7a46', { by: 1.2 });
    t.paste(mat, 2, 2, { w: 12, h: 12 });
    return cut(t, [
      [3, 3, 2, 2],
      [11, 3, 2, 2],
      [3, 11, 2, 2],
      [11, 11, 2, 2],
    ]);
  });
  add('block/ladder', (r) => {
    const t = fibres(r, '7d6139', { by: 0.8 });
    t.lift(2, 0, 1.2, 1, 16).lift(13, 0, 1.2, 1, 16).lift(4, 0, -2, 1, 16).lift(14, 0, -2, 1, 16);
    t.clear(0, 0, 2, 16).clear(15, 0, 1, 16).clear(5, 0, 7, 16);
    for (const y of [1, 5, 9, 13])
      for (let x = 1; x < 16; x++) t.dot(x, y, '7d6139', x > 1 && x < 15 ? 1.5 : 0).dot(x, y + 1, '7d6139', -1.8);
    return t;
  });
}
