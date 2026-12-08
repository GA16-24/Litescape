// The surfaces blocks are made of: wood, stone, soil, cloth, metal. Each gives a 16 x 16 tile in the color asked for.
import { cells, noise, Tile } from './paint.mjs';

const plain = (color, contrast = 1) => {
  const t = new Tile().fill(color);
  t.contrast = contrast;
  return t;
};

/** Short strokes of a lighter or darker tone, with the opposite tone along their lower side when lit is set. */
export function strokes(t, roll, { n, len = [2, 4], by = -1, lit = 0, down = false, box = [0, 0, t.w, t.h] }) {
  const [bx, by0, bw, bh] = box;
  for (let k = 0; k < n; k++) {
    const l = roll.int(...len);
    const x = bx + roll.int(0, bw - 1);
    const y = by0 + roll.int(0, bh - 1);
    for (let j = 0; j < l; j++) {
      const [px, py] = down ? [x, by0 + ((y - by0 + j) % bh)] : [bx + ((x - bx + j) % bw), y];
      t.lift(px, py, by);
      if (lit) t.lift(px + (down ? 1 : 0), py + (down ? 0 : 1), lit);
    }
  }
  return t;
}

/** Soft patches: noise in whole tones. */
export function mottle(t, roll, { by = 1, fx = 4, fy = 4, fine = 0.35 } = {}) {
  const big = noise(roll, t.w, t.h, fx, fy);
  const small = noise(roll, t.w, t.h, t.w / 2, t.h / 2);
  t.each((x, y, i) => t.lift(x, y, (big[i] * (1 - fine) + small[i] * fine) * 2.2 * by));
  return t;
}

/** Four boards. Each has a dark seam above, an upper edge that catches the light in places, and its own grain. */
export function planks(roll, color, { contrast = 1 } = {}) {
  const t = plain(color, contrast);
  for (let k = 0; k < 4; k++) {
    const y = k * 4;
    const joint = [3, 11, 6, 14][k];
    t.lift(0, y, roll.pick([-0.4, 0, 0.4]), 16, 4).lift(0, y, -3, 16, 1);
    for (const x of [joint + 1, joint + 8]) t.lift(x + roll.int(0, 1), y + 1, 1, roll.int(4, 6), 1);
    strokes(t, roll, { n: 2, len: [4, 7], by: -1.1, box: [0, y + 2, 16, 1] });
    strokes(t, roll, { n: 2, len: [3, 5], by: 1, box: [0, y + 2, 16, 2] });
    strokes(t, roll, { n: 1, len: [3, 6], by: -1, box: [0, y + 3, 16, 1] });
    if (k % 2) t.lift(joint, y + 1, -1.4, 1, 3);
  }
  return t;
}

/** Long fibres running down: stripped logs, and the poles of fences and ladders. */
export function fibres(roll, color, { contrast = 1, by = 1 } = {}) {
  const t = plain(color, contrast);
  let last = 0;
  const walk = Array.from({ length: 16 }, () => {
    last = last * 0.4 + (roll() * 2 - 1) * 0.9;
    return last;
  });
  // Less the average around each column, so no side of the tile is lighter than the other.
  walk.forEach((v, x) => {
    const around = [-3, -2, -1, 0, 1, 2, 3].reduce((sum, d) => sum + walk[(x + d + 16) % 16], 0) / 7;
    t.lift(x, 0, (v - around) * 1.2 * by, 1, 16);
  });
  for (let k = 0; k < 8; k++) {
    t.lift((k * 5) % 16, roll.int(0, 15), -1.1 * by, 1, roll.int(4, 8));
    t.lift((k * 5 + 2) % 16, roll.int(0, 15), 1 * by, 1, roll.int(3, 6));
  }
  return t;
}

/** Bark: ridges running down, lit on the left, broken by cracks. */
export function bark(roll, color, { contrast = 1, ridges = [4, 3, 3, 3, 3], wander = 1, cracks = 7, by = 1 } = {}) {
  const t = plain(color, contrast);
  const sway = noise(roll, 16, 16, 5, 4);
  let x0 = 0;
  for (const w of roll.shuffle(ridges)) {
    const base = roll.pick([-0.5, 0, 0.5]);
    for (let y = 0; y < 16; y++) {
      const dx = Math.round(sway[y * 16 + x0] * 0.8 * wander);
      for (let k = 0; k < w; k++) {
        const edge = k === w - 1 ? -2.6 : k === 0 ? 1.1 : k === w - 2 ? -0.5 : 0.3;
        t.lift(x0 + k + dx, y, (base + edge) * by);
      }
    }
    x0 += w;
  }
  strokes(t, roll, { n: cracks, len: [2, 3], by: -1 * by });
  strokes(t, roll, { n: cracks, len: [2, 4], by: 0.9 * by, down: true });
  return cap(t, -2.8 * by, 1.8 * by);
}

/** The sawn end of a log: rings a little off centre, a crack, and a rim of bark when a bark color is given. */
export function rings(roll, color, rim, { contrast = 1 } = {}) {
  const t = plain(color, contrast);
  const cx = 7.5 + (roll() - 0.5) * 4;
  const cy = 7.5 + (roll() - 0.5) * 4;
  const wob = noise(roll, 16, 16, 4, 4);
  t.each((x, y, i) => {
    const r = Math.hypot(x - cx, y - cy) * 0.8 + wob[i] * 0.4;
    t.tone[i] += r < 1 ? -1.6 : Math.floor(r) % 2 ? -1 : 0.7;
  });
  const [dx, dy] = roll.pick([
    [1, 1],
    [-1, 1],
    [1, -1],
    [-1, -1],
  ]);
  for (let k = 2; k < 6; k++) t.lift(Math.round(cx + dx * k), Math.round(cy + dy * k * 0.6), -1.5);
  if (rim)
    t.each((x, y) => {
      const e = Math.min(x, y, 15 - x, 15 - y);
      if (e === 0) t.dot(x, y, rim, roll.pick([-1, 0, 0, 1]));
      else if (e === 1 && (x * 5 + y * 3) % 4 > 1) t.lift(x, y, -1.4);
    });
  return t;
}

/** Keeps every tone within a range, so strokes that happen to cross don't make a spot that shows when the tile repeats. */
export function cap(t, low, high) {
  return t.each((_x, _y, i) => {
    t.tone[i] = Math.max(low, Math.min(high, t.tone[i]));
  });
}

/** Natural stone: flat layers, lit above and shaded below, spread evenly. */
export function stone(roll, color, { contrast = 1, by = 1, layers = 9 } = {}) {
  const t = plain(color, contrast);
  mottle(t, roll, { by: 0.45 * by, fx: 3, fy: 6, fine: 0.2 });
  const at = roll.int(0, 15);
  for (let k = 0; k < layers; k++) {
    const x = Math.floor(at + k * 9.9) % 16;
    const y = Math.floor((k * 16) / layers + roll() * 0.9);
    const l = roll.int(3, 6);
    t.lift(x, y, -1.3 * by, l, 1).lift(x + 1, y + 1, 1 * by, l - 1, 1);
    if (k % 2) t.lift(x + 8, y, 1 * by, roll.int(2, 4), 1);
  }
  return cap(t, -1.6 * by, 1.4 * by);
}

/** Grains of several tones packed together: granite, diorite, dirt. */
export function grains(roll, color, { n = 60, tones = [-2, -1, 0, 0, 1], contrast = 1, stretch = 1 } = {}) {
  const t = plain(color, contrast);
  const { cell } = cells(roll, 16, 16, n, stretch);
  const each = Array.from({ length: n }, (_, k) => tones[k % tones.length]);
  const mixed = roll.shuffle(each);
  t.each((x, y, i) => t.lift(x, y, mixed[cell[i]]));
  return t;
}

/** Rounded stones with dark gaps: cobblestone, gravel. */
export function cobbles(roll, color, { n = 9, gap = -3, contrast = 1, stretch = 1.15, dome = 1, width = 1 } = {}) {
  const t = plain(color, contrast);
  const { cell, inside } = cells(roll, 16, 16, n, stretch);
  const own = Array.from({ length: n }, () => roll.pick([-0.8, 0, 0, 0.8]));
  const at = (x, y) => Math.min(3, inside[t.i(x, y)]);
  t.each((x, y, i) => {
    if (inside[i] < width) t.tone[i] += gap;
    else t.tone[i] += own[cell[i]] + dome * Math.max(-1.6, Math.min(1.8, (at(x + 1, y + 1) - at(x - 1, y - 1)) * 0.8));
  });
  return t;
}

/** Laid bricks: w x h each, every other row shifted, mortar above and to the left. */
export function bricks(roll, color, o = {}) {
  const { w = 8, h = 4, mortar = -3, vary = 0.8, rough = 0.5, shift = w / 2, contrast = 1, mortarColor } = o;
  const t = plain(color, contrast);
  if (rough) mottle(t, roll, { by: rough * 0.6, fx: 6, fy: 6, fine: 0.6 });
  for (let r = 0; r * h < 16; r++)
    for (let c = 0; c * w < 16; c++) {
      const x = c * w + (r % 2 ? shift : 0);
      const y = r * h;
      t.lift(x, y, (roll() * 2 - 1) * vary, w, h);
      for (let k = 0; k < w; k++) mark(x + k, y);
      for (let k = 1; k < h; k++) mark(x, y + k);
      if (h > 2) {
        t.lift(x + 1, y + 1, 1.1, w - 1, 1).lift(x + 1, y + h - 1, -0.9, w - 1, 1);
        if (w > 4) t.lift(x + w - 1, y + 1, -0.7, 1, h - 2);
      }
    }
  function mark(x, y) {
    const [px, py] = [x % 16, y % 16];
    if (mortarColor) t.dot(px, py, mortarColor, roll.pick([-0.6, 0, 0.6]));
    else t.tone[t.i(px, py)] = mortar;
  }
  return t;
}

/** A dressed block: a lit and shaded edge around a nearly even face. */
export function slab(roll, color, { contrast = 1, face = 0.4, light = 1.4, dark = -1.8 } = {}) {
  const t = plain(color, contrast);
  if (face) mottle(t, roll, { by: face, fx: 4, fy: 4, fine: 0.5 });
  return t.bevel(0, 0, 16, 16, light, dark);
}

/** Cracks across a tile, each dark with a lit lower lip. */
export function crack(t, roll, n = 3) {
  for (let k = 0; k < n; k++) {
    let x = roll.int(2, 13);
    let y = roll.int(1, 12);
    const turn = roll.pick([-1, 1]);
    for (let j = 0; j < roll.int(4, 7); j++) {
      t.lift(x, y, -2.6);
      t.lift(x + turn, y + 1, 0.8);
      if (roll() < 0.6) x += turn;
      if (roll() < 0.75) y++;
    }
  }
  return t;
}

/** Moss growing in patches over another tile, in its dark joints first. */
export function moss(t, roll, color, share = 0.34) {
  const a = noise(roll, t.w, t.h, 4, 4);
  const b = noise(roll, t.w, t.h, 8, 8);
  const v = a.map((n, i) => n * 0.6 + b[i] * 0.9 + (t.tone[i] < -2 ? 0.5 : 0));
  const cut = [...v].sort((p, q) => q - p)[Math.floor(v.length * share)];
  t.each((x, y, i) => {
    if (v[i] > cut)
      t.dot(x, y, color, t.tone[i] * 0.45 + (v[t.i(x, y - 1)] > cut ? 0 : 1.4) + roll.pick([-1, 0, 0, 1]));
  });
  return t;
}

/** Knitted cloth: slanted stitches in rows. */
export function knit(roll, color, { contrast = 1, by = 1 } = {}) {
  const t = plain(color, contrast);
  t.each((x, y, i) => {
    const row = Math.floor(y / 2);
    const s = (x + (row % 2 ? y % 2 : 3 - (y % 2)) + row) % 4;
    t.tone[i] += [0.9, 0.2, -0.4, -1.2][s] * by;
  });
  mottle(t, roll, { by: 0.35 * by, fx: 4, fy: 4, fine: 0.2 });
  return t;
}

/** Fine powder. */
export function powder(roll, color, { contrast = 1, by = 1 } = {}) {
  const t = plain(color, contrast);
  t.each((x, y) => t.lift(x, y, roll.pick([-1, -0.6, 0, 0, 0, 0.6, 1]) * by));
  return mottle(t, roll, { by: 0.4 * by, fx: 3, fy: 5, fine: 0.2 });
}

/** A metal or mineral block: a bright rim, a plate inside it and a glint. */
export function ingot(roll, color, { contrast = 1, plate = true, glint = 1, rows = 0 } = {}) {
  const t = plain(color, contrast);
  mottle(t, roll, { by: 0.25, fx: 3, fy: 3, fine: 0.2 });
  t.bevel(0, 0, 16, 16, 2.2, -2.4);
  if (plate) t.bevel(2, 2, 12, 12, -1.4, 1.2).lift(3, 3, 0.6, 10, 10);
  for (let k = 1; k <= rows; k++) t.lift(3, Math.round((k * 12) / (rows + 1)) + 2, -1.2, 10, 1);
  for (let k = 0; k < 5 * glint; k++) t.lift(4 + k, 8 - k, 1.6).lift(5 + k, 9 - k, 0.9);
  return t;
}

const LEAVES = {
  1: ['##|#.', '##|.#', '##|##', '.#|##'],
  2: ['##.|.##', '.##|##.', '###|.#.', '##.|###', '.#.|###'],
  3: ['.##|###|##.', '##.|###|.##', '###|###', '.#.|###|###'],
  4: ['#...|.##.|..##', '...#|.##.|##..', '#|#|##|.#'],
};
const GAPS = ['##', '#|#', '##|#.', '##|.#', '#.|##', '##|##'];
/** Leaves heaped on one another, dark ones behind, lit from the top left. gaps is the share left see-through. */
export function leaves(roll, color, { contrast = 1, gaps = 0.3, size = 2, n = 46, dark = -3, light = 2 } = {}) {
  const t = plain(color, contrast);
  t.lift(0, 0, dark - 0.5, 16, 16);
  const cut = (form, x, y) =>
    form.split('|').flatMap((row, j) => [...row].flatMap((ch, l) => (ch === '#' ? [[x + l, y + j, j, l]] : [])));
  for (let k = 0; k < n; k++) {
    const form = roll.pick(LEAVES[size]);
    const high = form.split('|').length - 1;
    for (const [x, y, j, l] of cut(form, roll.int(0, 15), roll.int(0, 15)))
      t.tone[t.i(x, y)] = dark + ((light - dark) * k) / n + (j === 0 ? (l < 2 ? 1.4 : 0.6) : j === high ? -1 : 0);
  }
  // Open gaps of a few pixels where it's darkest, apart from one another while there's room.
  const spots = [];
  for (let k = 0; k < 256; k++) {
    const at = cut(roll.pick(GAPS), k % 16, k >> 4).map(([x, y]) => t.i(x, y));
    spots.push([at.reduce((sum, i) => sum + t.tone[i], 0) / at.length + roll() * 1.5, at]);
  }
  spots.sort((a, b) => a[0] - b[0]);
  let left = Math.round(gaps * 256);
  for (const apart of [true, false])
    for (const [, at] of spots) {
      if (left < 1) break;
      const near = at.some((i) => [0, -1, 1, -16, 16].some((d) => !t.ink[(i + d + 256) % 256]));
      if (apart && near) continue;
      for (const i of at) {
        if (t.ink[i]) left--;
        t.ink[i] = 0;
      }
    }
  return t;
}
