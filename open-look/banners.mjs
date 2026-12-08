// Banner and shield patterns. Each is a shape on a cloth: test(u, v, w, h) says whether a pixel belongs to it.
// They're white, and the game's dye colors them.

import { BADGES } from './items.mjs';
import { Tile } from './paint.mjs';
import { boards as boardsOn } from './sheets.mjs';

const half = (v, n) => v + 0.5 < n / 2;
/** How far along a slope from the top left (0) to the bottom right (1) a pixel is, and the other way. */
const fall = (x, y, w, h) => (x + 0.5) / w - (y + 0.5) / h;
const rise = (x, y, w, h) => (x + 0.5) / w + (y + 0.5) / h - 1;
const square = (x, y, w) => x < w * 0.5 && y < w * 0.5;
const third = (v, n) => v >= Math.round(n * 0.35) && v < Math.round(n * 0.65);
const tooth = (x, y, w) => y < 5 - Math.abs((x % (w / 4)) - w / 8 + 0.5) * 1.6;

const SHAPES = {
  base: () => true,
  border: (x, y, w, h) => Math.min(x, y, w - 1 - x, h - 1 - y) < 2,
  curly_border: (x, y, w, h) =>
    Math.min(x, w - 1 - x) < 2 + Math.sin(y * 1.2) || Math.min(y, h - 1 - y) < 2 + Math.sin(x * 1.2),
  bricks: (x, y) => !(y % 5 === 4 || (x + (Math.floor(y / 5) % 2) * 4) % 8 === 7),
  circle: (x, y, w, h) => Math.hypot(x + 0.5 - w / 2, y + 0.5 - h / 2) < w * 0.31,
  rhombus: (x, y, w, h) => Math.abs(x + 0.5 - w / 2) / (w * 0.42) + Math.abs(y + 0.5 - h / 2) / (w * 0.62) < 1,
  cross: (x, y, w, h) => Math.abs(fall(x, y, w, h)) < 0.13 || Math.abs(rise(x, y, w, h)) < 0.13,
  straight_cross: (x, y, w, h) => Math.abs(x + 0.5 - w / 2) < 2.2 || Math.abs(y + 0.5 - h / 2) < 2.2,
  diagonal_left: (x, y, w, h) => rise(x, y, w, h) < 0,
  diagonal_right: (x, y, w, h) => fall(x, y, w, h) > 0,
  diagonal_up_left: (x, y, w, h) => fall(x, y, w, h) < 0,
  diagonal_up_right: (x, y, w, h) => rise(x, y, w, h) > 0,
  half_horizontal: (_x, y, _w, h) => half(y, h),
  half_horizontal_bottom: (_x, y, _w, h) => !half(y, h),
  half_vertical: (x, _y, w) => half(x, w),
  half_vertical_right: (x, _y, w) => !half(x, w),
  gradient: (_x, y, _w, h) => 1 - y / (h - 1),
  gradient_up: (_x, y, _w, h) => y / (h - 1),
  small_stripes: (x, _y, w) => Math.floor((x * 9) / w) % 2 === 1,
  square_bottom_left: (x, y, w, h) => square(x, h - 1 - y, w),
  square_bottom_right: (x, y, w, h) => square(w - 1 - x, h - 1 - y, w),
  square_top_left: (x, y, w) => square(x, y, w),
  square_top_right: (x, y, w) => square(w - 1 - x, y, w),
  stripe_bottom: (_x, y, _w, h) => y >= h * 0.68,
  stripe_top: (_x, y, _w, h) => y < h * 0.32,
  stripe_left: (x, _y, w) => x < w * 0.32,
  stripe_right: (x, _y, w) => x >= w * 0.68,
  stripe_center: (x, _y, w) => third(x, w),
  stripe_middle: (_x, y, _w, h) => Math.abs(y + 0.5 - h / 2) < h * 0.13,
  stripe_downright: (x, y, w, h) => Math.abs(fall(x, y, w, h)) < 0.17,
  stripe_downleft: (x, y, w, h) => Math.abs(rise(x, y, w, h)) < 0.17,
  triangle_bottom: (x, y, w, h) => h - y > 0 && Math.abs(x + 0.5 - w / 2) < (y - h * 0.52) * (w / h) * 1.06,
  triangle_top: (x, y, w, h) => Math.abs(x + 0.5 - w / 2) < (h * 0.48 - y) * (w / h) * 1.06,
  triangles_bottom: (x, y, w, h) => tooth(x, h - 1 - y, w),
  triangles_top: (x, y, w) => tooth(x, y, w),
};
const NAMES = { ...SHAPES };
for (const n of ['creeper', 'skull', 'flower', 'mojang', 'globe', 'piglin', 'flow', 'guster']) {
  const rows = BADGES[n];
  NAMES[n] = (x, y, w, h) => {
    const s = w > 14 ? 2 : 1;
    const [k, j] = [Math.floor((x - (w - 7 * s) / 2) / s), Math.floor((y - (h - 7 * s) / 2) / s)];
    return rows[j]?.[k] === '#';
  };
}

/** Paints a pattern on the front of a cloth w x h at 1, 1 and, seen from behind, on its back. */
function cloth(t, test, w, h, tone = () => 0) {
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const v = test(x, y, w, h);
      if (!v) continue;
      const alpha = Math.round(v * 255);
      t.dot(1 + x, 1 + y, 'f4f4f4', tone(x, y), alpha).dot(2 + w + (w - 1 - x), 1 + y, 'f4f4f4', tone(x, y), alpha);
    }
  return t;
}
const blank = () => {
  const t = new Tile(64);
  t.settle = false;
  return t;
};
// Cloth hangs in soft folds.
const folds = (x, y) => [0.4, 0.2, 0, -0.5][Math.floor((x + y * 0.1) / 2) % 4];

export default function banners(add) {
  for (const [n, test] of Object.entries(NAMES)) {
    add(`entity/banner/${n}`, () => {
      const t = cloth(blank(), test, 20, 40, n === 'base' ? folds : undefined);
      return n === 'base'
        ? t.rect(1, 0, 40, 1, 'f4f4f4').rect(0, 1, 1, 40, 'f4f4f4').rect(21, 1, 1, 40, 'f4f4f4', -1)
        : t;
    });
    // On a shield, the front inside the rim.
    add(`entity/shield/${n}`, () => {
      const t = blank();
      for (let y = 0; y < 20; y++)
        for (let x = 0; x < 10; x++) {
          const v = test(x, y, 10, 20);
          if (v) t.dot(2 + x, 2 + y, 'f4f4f4', 0, Math.round(v * 255));
        }
      return t;
    });
  }
  const shield = (plain) => (r) => {
    const t = new Tile(64);
    const wood = boardsOn(t, r, plain ? '7a5a34' : 'c9c2b4');
    wood(1, 1, 12, 22);
    boardsOn(t, r, '7a5a34')(14, 1, 12, 22);
    t.rect(1, 0, 24, 1, 'a9acb0').rect(0, 1, 1, 22, 'a9acb0').rect(13, 1, 1, 22, 'a9acb0', -1);
    boardsOn(t, r, '6a4a28')(26, 0, 16, 12);
    t.rect(1, 1, 12, 1, 'a9acb0', 1)
      .rect(1, 22, 12, 1, 'a9acb0', -1)
      .rect(1, 1, 1, 22, 'a9acb0', 1)
      .rect(12, 1, 1, 22, 'a9acb0', -1);
    return plain ? t.rect(6, 10, 2, 3, 'a9acb0') : t;
  };
  for (const p of ['shield/', '']) {
    add(`entity/${p}shield_base`, shield(false));
    add(`entity/${p}shield_base_nopattern`, shield(true));
  }
}
