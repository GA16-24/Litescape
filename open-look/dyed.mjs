// Blocks that come in sixteen colors, and the undyed ones beside them.
import { mix, Tile } from './paint.mjs';
import { fibres, knit, mottle, planks, powder, strokes } from './surfaces.mjs';

/** wool, concrete, concrete powder, terracotta, glass: each block's own idea of the color. */
export const DYES = {
  white: ['e9ebec', 'cfd5d6', 'e2e3e4', 'd2b2a1', 'f4f6f6'],
  orange: ['f07617', 'e06104', 'e38422', 'a25427', 'd87f34'],
  magenta: ['be46b4', 'a9319f', 'c155b9', '96586d', 'b24ed6'],
  light_blue: ['3bafd9', '258ac7', '4bb5d5', '716d8a', '6699d8'],
  yellow: ['f8c62a', 'f0af18', 'e9c738', 'ba8525', 'e4e435'],
  lime: ['70b91c', '5fa91a', '7dbd2c', '687636', '7fcc1c'],
  pink: ['ed8dac', 'd6668f', 'e59ab5', 'a24f50', 'f180a5'],
  gray: ['40454a', '373a3f', '4e5256', '3a2b25', '4c4c4c'],
  light_gray: ['8e8e87', '7d7d74', '9b9b95', '876b62', '999999'],
  cyan: ['178a91', '167788', '26949d', '575b5b', '4c7f99'],
  purple: ['7a2cac', '65219b', '8439b1', '764757', '7f40b1'],
  blue: ['363a9d', '2e308f', '474aa6', '4a3c5b', '344db1'],
  brown: ['72492a', '603c21', '7e5637', '4d3325', '664c34'],
  green: ['556e1e', '495b25', '61772e', '4c532b', '667f34'],
  red: ['a12825', '8e2222', 'a83734', '8f3e30', '993434'],
  black: ['16161b', '0a0c11', '1a1c21', '251811', '191919'],
};

/** Glazed terracotta: [background, pattern, second pattern, accent, which motif]. Four tiles turned around make a rosette. */
const GLAZED = {
  white: ['dfe8e4', '8fc6c8', 'e3cf7c', '5b8fb0', 'petal'],
  orange: ['b9803a', '4f9f9a', 'cfc9a0', '3d6f86', 'fan'],
  magenta: ['cf5fc0', 'e49bd9', '9c3a94', 'f3d4ef', 'arrow'],
  light_blue: ['5fa8d6', 'b7dcef', '3a78b8', 'f0f4f4', 'wave'],
  yellow: ['efc552', 'f7e6a4', 'cf8f2b', '8c6a2a', 'sun'],
  lime: ['a5c83a', 'd4e685', '6f9a22', 'f2f0c8', 'leaf'],
  pink: ['ec9db8', 'f8cfdc', 'd26a91', 'ffffff', 'knot'],
  gray: ['4f565b', '757f85', '343a40', '9aa5aa', 'grid'],
  light_gray: ['93a5a7', 'c1cdcd', '6b8688', 'e6ecea', 'sun'],
  cyan: ['357a80', '5fa9aa', '1f545c', 'b1823f', 'fan'],
  purple: ['70339a', '9b5cc4', '4a1c74', 'd9aee8', 'petal'],
  blue: ['2c3f8c', '4a69bf', '1b2b63', 'e3c25b', 'star'],
  brown: ['7d6650', 'a88e6c', '54402f', '6f9aa0', 'leaf'],
  green: ['728c40', 'a3b870', '4b6326', 'ddd9b0', 'knot'],
  red: ['b73d36', 'd9726a', '8a211f', 'f0c9a8', 'arrow'],
  black: ['3a2022', '7b2b2c', '1e1316', 'a5473f', 'star'],
};
const MOTIFS = {
  petal: (x, y) => {
    const r = Math.hypot(x, y);
    const p = Math.abs(x - y);
    return r < 3.5 ? 3 : p < 4.2 - Math.abs(r - 11) * 0.5 ? (p < 1.6 ? 2 : 1) : Math.hypot(15 - x, 15 - y) < 3 ? 2 : 0;
  },
  fan: (x, y) => {
    const r = Math.hypot(x, y);
    return r < 3 ? 3 : r < 5 ? 2 : r > 7 && r < 10 ? 1 : r > 11 && r < 12.4 ? 2 : r > 18 ? 1 : 0;
  },
  arrow: (x, y) => {
    const d = Math.abs(x - y);
    const s = x + y;
    return d < 2 && s > 6 && s < 27 ? 3 : d + Math.abs(s - 9) < 8 ? (d + Math.abs(s - 9) > 5 ? 2 : 1) : s > 25 ? 1 : 0;
  },
  wave: (x, y) => {
    const v = Math.sin((x + Math.sin(y * 0.42) * 3) * 0.8);
    return x + y < 5 ? 3 : v > 0.55 ? 1 : v < -0.7 ? 2 : 0;
  },
  sun: (x, y) => {
    const r = Math.hypot(x, y);
    const a = Math.atan2(y, x) * 8;
    return r < 4 ? 3 : r < 6 ? 2 : r < 12 && Math.sin(a * 1.5) > 0.1 ? 1 : r > 17 ? 2 : 0;
  },
  leaf: (x, y) => {
    const u = (x + y) / 2;
    const d = Math.abs(x - y) / 2;
    const w = u < 4 ? 0 : u < 13 ? Math.sin(((u - 4) / 9) * Math.PI) * 3.6 : 0;
    return d < 0.6 && u > 2 ? 2 : d < w ? 1 : (x < 2 || y < 2) && x + y < 9 ? 3 : 0;
  },
  knot: (x, y) => {
    const r = Math.hypot(x - 8, y - 8);
    const c = Math.hypot(x, y);
    return (r > 3.4 && r < 5.6) || (c > 6 && c < 8)
      ? c > 6 && c < 8 && !(r > 3.4 && r < 5.6)
        ? 2
        : 1
      : r < 1.5
        ? 3
        : 0;
  },
  grid: (x, y) => {
    const d = Math.abs(((x + y) % 8) - 4);
    const e = Math.abs(((x - y + 16) % 8) - 4);
    return d < 1 || e < 1 ? (d < 1 && e < 1 ? 3 : 1) : d > 3 && e > 3 ? 2 : 0;
  },
  star: (x, y) => {
    const s = Math.min(x, y) * 2.2 + Math.max(x, y);
    return x + y < 3
      ? 3
      : s < 13
        ? s < 9
          ? 1
          : 2
        : Math.hypot(15 - x, 15 - y) < 5
          ? Math.hypot(15 - x, 15 - y) < 2.5
            ? 3
            : 1
          : 0;
  },
};
function glazed(dye) {
  const colors = GLAZED[dye];
  const motif = MOTIFS[colors[4]];
  const t = new Tile();
  t.settle = false;
  t.each((x, y) => t.dot(x, y, colors[motif(x, y)]));
  // A glaze: each shape is lit where it begins.
  const at = (x, y) => (t.has(x, y) ? t.ink[t.i(x, y)] : 0);
  t.each((x, y, i) => {
    if (at(x, y) !== at(x - 1, y - 1) && t.has(x - 1, y - 1)) t.tone[i] += 0.9;
    if (at(x, y) !== at(x + 1, y + 1) && t.has(x + 1, y + 1)) t.tone[i] -= 0.9;
  });
  return t;
}

function pane(color, inner, rim) {
  const t = new Tile().fill(color, 0, inner);
  t.settle = false;
  t.each((x, y) => {
    const e = Math.min(x, y, 15 - x, 15 - y);
    if (e === 0) t.dot(x, y, color, x === 0 || y === 0 ? 1 : -1, rim);
  });
  for (let k = 0; k < 4; k++) t.dot(2 + k, 6 - k, color, 2, inner + 40);
  for (let k = 0; k < 2; k++) t.dot(5 + k, 5 - k, color, 1.4, inner + 25);
  return t;
}

/** The candle's sheet: its side at 0,8, its top at 0,6, its foot at 0,14 and the wick at 0,5. */
function candle(roll, color, lit) {
  const t = new Tile();
  t.settle = false;
  for (let y = 6; y < 16; y++)
    t.dot(0, y, color, y < 8 ? 1 : y > 13 ? -2 : 0.6).dot(1, y, color, y < 8 ? 0 : y > 13 ? -2 : -1);
  t.lift(0, 8, 1.4, 2, 1);
  if (lit)
    t.dot(0, 8, mix(color, 'ffe2a8', 0.4), 1)
      .dot(1, 8, mix(color, 'ffe2a8', 0.3))
      .lift(0, 9, 1.4, 2, 1);
  t.dot(1, 10 + roll.int(0, 1), color, 0.8);
  return t
    .dot(0, 5, lit ? 'ffcf6b' : '3a322c')
    .dot(0, 6, lit ? 'f7a33c' : '4a3f36', 0)
    .dot(1, 6, color, 1);
}

/** Candles and beds that aren't the shade of their wool. */
const WAX = { blue: '3850ac', gray: '525f62', black: '28273c', yellow: 'd6a936' };
export const COVERS = { blue: '415ab9', gray: '5d6a6e', light_blue: '2aa0d6', green: '567418' };
const LEG = '94733f';
/** A bed: the cover in its color over a pale sheet, on wooden legs. */
function bed(add, dye, [cloth]) {
  const wool = COVERS[dye] ?? cloth;
  const cover = (r) => knit(r, wool, { by: 0.6 });
  const sheet = mix('e9e7e2', wool, 0.04);
  add(`block/${dye}_bed_head_up`, (r) => {
    const t = cover(r);
    t.rect(0, 0, 16, 7, mix(sheet, wool, 0.5));
    for (const x of [1, 9]) t.rect(x, 1, 6, 4, 'f4f3ef').bevel(x, 1, 6, 4, 0.6, -2);
    return t.rect(0, 7, 16, 1, sheet, 0.6).rect(0, 8, 16, 1, sheet, -0.6).lift(0, 9, -2, 16, 1).lift(0, 11, 1, 16, 1);
  });
  add(`block/${dye}_bed_foot_up`, (r) =>
    cover(r).lift(0, 13, -1.4, 16, 1).lift(0, 14, 0.8, 16, 1).lift(0, 15, -1.6, 16, 1),
  );
  const side = (r, from, to) => {
    const t = new Tile();
    legs(t, r);
    t.paste(knit(r, wool, { by: 0.6 }), 0, 7, { y: 7, h: 4 });
    for (let x = from; x < to; x++) for (let y = 7; y < 10; y++) t.dot(x, y, sheet, y === 7 ? 0.4 : -0.6);
    // The cover hangs over the boards in scallops, so a bed keeps its color from the side.
    for (let x = 0; x < 16; x++)
      t.lift(x, 7, 1)
        .dot(x, 11, x % 4 === 3 ? LEG : wool, x % 4 === 3 ? -2 : -1.4)
        .dot(x, 12, LEG, -1.8);
    return t;
  };
  const legs = (t, r) => t.paste(fibres(r, LEG), 0, 11, { h: 5 }).lift(0, 15, -1.4, 16, 1);
  add(`block/${dye}_bed_head_west`, (r) => side(r, 0, 9));
  add(`block/${dye}_bed_head_east`, (r) => side(r, 7, 16));
  for (const s of ['west', 'east', 'south']) add(`block/${dye}_bed_foot_${s}`, (r) => side(r, 0, 0));
}

export default function dyed(add) {
  for (const [dye, colors] of Object.entries(DYES)) {
    const [wool, concrete, dust, clay, glass] = colors;
    add(`block/${dye}_wool`, (r) => knit(r, wool));
    add(`block/${dye}_concrete`, (r) => mottle(new Tile().fill(concrete), r, { by: 0.22, fx: 4, fy: 4, fine: 0.5 }));
    add(`block/${dye}_concrete_powder`, (r) => powder(r, dust));
    add(`block/${dye}_terracotta`, (r) => terracotta(r, clay));
    add(`block/${dye}_glazed_terracotta`, () => glazed(dye));
    add(`block/${dye}_stained_glass`, () => pane(glass, 115, 200));
    add(`block/${dye}_stained_glass_pane_top`, () => {
      const t = new Tile();
      t.settle = false;
      return t.rect(7, 0, 1, 16, glass, 1, 200).rect(8, 0, 1, 16, glass, -0.5, 200);
    });
    add(`block/${dye}_candle`, (r) => candle(r, WAX[dye] ?? mix(wool, concrete, 0.5), false));
    add(`block/${dye}_candle_lit`, (r) => candle(r, WAX[dye] ?? mix(wool, concrete, 0.5), true));
    bed(add, dye, colors);
  }
  add('block/bed_down', (r) => fibres(r, LEG).bevel(0, 0, 16, 16, 0.8, -1.4));
  add('block/bed_head_north', (r) => {
    const t = new Tile().paste(planks(r, LEG), 0, 7, { y: 8, h: 6 });
    t.rect(1, 7, 14, 3, 'e9e7e2').lift(1, 9, -1.6, 14, 1);
    return t.paste(fibres(r, LEG), 0, 13, { h: 3 });
  });
  add('block/straw_bed', (r) => {
    const t = new Tile(64).fill('9b811c');
    strokes(strokes(t, r, { n: 420, len: [2, 6], by: 1.2 }), r, { n: 420, len: [2, 6], by: -1.2 });
    // Two ties around the mat, then loose ends of straw on the flaps at its edges. dir: which side a flap is sewn to.
    for (const y of [29, 37]) t.rect(16, y, 32, 1, 'a33a2a');
    const flap = (x, y, w, h, dir) => {
      const across = dir === 'up';
      for (let k = 0; k < (across ? w : h); k++) {
        const long = r.pick([0, 1, 2, 3]);
        for (let j = long; j < (across ? h : w); j++) {
          if (across) t.clear(x + k, y + j);
          else t.clear(dir === 'left' ? x + j : x + w - 1 - j, y + k);
        }
      }
    };
    flap(48, 17, 3, 24, 'right');
    flap(51, 17, 3, 24, 'right');
    flap(54, 17, 3, 24, 'left');
    flap(57, 17, 3, 24, 'left');
    for (const [x, y, h] of [
      [0, 0, 8],
      [0, 13, 5],
      [0, 25, 13],
    ]) {
      flap(x, y, 2, h, 'right');
      flap(x + 2, y, 2, h, 'left');
    }
    for (const x of [4, 6]) flap(x, 25, 2, 13, 'left');
    for (const x of [40, 42]) {
      flap(x, 0, 2, 8, 'left');
      flap(x, 13, 2, 5, 'left');
    }
    flap(0, 45, 16, 3, 'up');
    flap(0, 48, 16, 3, 'up');
    return t;
  });
  add('block/straw_bed_particle', (r) =>
    strokes(strokes(new Tile().fill('ab9424'), r, { n: 26, len: [2, 6], by: 1.2 }), r, {
      n: 26,
      len: [2, 6],
      by: -1.2,
    }),
  );
  add('block/terracotta', (r) => terracotta(r, '985e45'));
  function terracotta(r, c) {
    const t = mottle(new Tile().fill(c), r, { by: 0.45, fx: 3, fy: 6, fine: 0.25 });
    return strokes(t, r, { n: 5, len: [3, 6], by: -0.7 });
  }
  add('block/candle', (r) => candle(r, 'e3c99c', false));
  add('block/candle_lit', (r) => candle(r, 'e3c99c', true));
  add('block/glass', () => {
    const t = new Tile();
    t.settle = false;
    t.each((x, y) => {
      const e = Math.min(x, y, 15 - x, 15 - y);
      const corner = Math.max(Math.min(x, 15 - x), Math.min(y, 15 - y));
      if (e === 0) t.dot(x, y, 'b4dade', corner < 2 ? -1.4 : 0);
      else if (corner === 1) t.dot(x, y, 'b4dade', -1);
    });
    for (let k = 0; k < 4; k++) t.dot(10 + k, 13 - k, 'd9f0f2', 1, 130);
    for (let k = 0; k < 2; k++) t.dot(9 + k, 11 - k, 'd9f0f2', 1, 100);
    return t;
  });
  add('block/glass_pane_top', () => {
    const t = new Tile();
    t.settle = false;
    return t.rect(7, 0, 1, 16, 'aad2d8', 1).rect(8, 0, 1, 16, 'aad2d8', -0.5);
  });
  add('block/tinted_glass', () => pane('2c2730', 215, 255));
}
