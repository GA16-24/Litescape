// Cut-out shapes drawn as rows of letters, one letter per color. The shading is added here, so all of them share one hand.
import { Tile } from './paint.mjs';

export const rows = (text) =>
  text
    .trim()
    .split('\n')
    .map((r) => r.trim());

/**
 * Paints a shape. key: letter -> color or [color, tone]; a dot is see-through. Every patch of one letter is lit along
 * its top and left and shaded along its bottom and right; edge darkens the shape's whole outline.
 */
export function shape(t, text, key, x0 = 0, y0 = 0, { by = 1, edge = 0, flip = false } = {}) {
  const list = (Array.isArray(text) ? text : rows(text)).map((r) => (flip ? [...r].reverse().join('') : r));
  const at = (x, y) => list[y]?.[x] ?? '.';
  list.forEach((row, y) => {
    [...row].forEach((ch, x) => {
      const k = key[ch];
      if (!k) return;
      const [color, tone = 0, alpha = 255] = Array.isArray(k) ? k : [k];
      const other = (dx, dy) => (at(x + dx, y + dy) !== ch ? 1 : 0);
      const light = Math.max(other(0, -1), other(-1, 0)) - Math.max(other(0, 1), other(1, 0));
      const out = ['0,-1', '0,1', '-1,0', '1,0'].some((d) => {
        const [dx, dy] = d.split(',').map(Number);
        return !key[at(x + dx, y + dy)];
      });
      t.dot(x0 + x, y0 + y, color, tone + light * 1.3 * by - (out ? edge : 0), alpha);
    });
  });
  return t;
}
export const sprite = (text, key, o = {}) => {
  const list = rows(text);
  const t = new Tile(o.w ?? 16, o.h ?? o.w ?? 16);
  t.settle = false;
  return shape(t, list, key, o.x ?? 0, o.y ?? 0, o);
};

/** A tile that keeps the tones it's given: for plants and icons, where a color covers only a few pixels. */
export const blank = (w = 16, h = w) => {
  const t = new Tile(w, h);
  t.settle = false;
  return t;
};

/** One blade from its foot up, bending by lean pixels on the way. */
export function blade(t, x, y, h, lean, color, { wide = 0, dark = -1.8, tip = 1.4 } = {}) {
  for (let k = 0; k < h; k++) {
    const u = k / Math.max(1, h - 1);
    const px = Math.round(x + lean * u * u);
    const tone = dark + (tip - dark) * u;
    t.dot(px, y - k, color, tone);
    if (k < h * wide) t.dot(px + 1, y - k, color, tone - 1.2);
  }
  return t;
}
/** A tuft of blades fanning out from the ground. */
export function tuft(r, color, { n = 10, h = [6, 13], spread = 6, lean = 4, t = blank(), y = 15, wide = 0.5 } = {}) {
  for (const k of r.shuffle(Array.from({ length: n }, (_, j) => j))) {
    const u = n === 1 ? 0 : (k / (n - 1)) * 2 - 1;
    const tall = h[1] - Math.abs(u) * (h[1] - h[0]) * 0.6 - r() * (h[1] - h[0]) * 0.5;
    blade(t, Math.round(7.5 + u * spread), y, Math.round(tall), Math.round(u * lean + r.pick([-1, 0, 1])), color, {
      wide,
      dark: -2 + r.pick([0, 0.6]),
    });
  }
  return t;
}
/** A pointed leaf growing sideways from a stem: dir -1 is left. */
export function leaf(t, x, y, dir, len, color, rise = 1) {
  for (let k = 0; k < len; k++) {
    const py = y - Math.round(k * 0.5 * rise);
    t.dot(x + dir * k, py, color, dir < 0 ? 1 : 0.4);
    if (k > 0 && k < len - 1) t.dot(x + dir * k, py + 1, color, -1.2);
  }
  return t;
}
export function stem(t, x, y0, y1, color, wide = 1) {
  for (let y = y0; y <= y1; y++) {
    t.dot(x, y, color, 0.4 - (y - y0) * 0.05);
    if (wide > 1) t.dot(x + 1, y, color, -1.4);
  }
  return t;
}

/** Makes a flat cut-out look solid: a dark outline, lit inside its top and left, shaded inside its bottom and right. */
export function relief(t, by = 1) {
  const edge = (x, y) =>
    t.solid(x, y) &&
    [
      [0, -1],
      [0, 1],
      [-1, 0],
      [1, 0],
    ].some(([dx, dy]) => !t.solid(x + dx, y + dy));
  const add = [];
  t.each((x, y, i) => {
    if (!t.solid(x, y)) return;
    if (edge(x, y)) add.push([i, t.solid(x, y + 1) && t.solid(x + 1, y) ? -3 : -5]);
    else {
      const lit = edge(x, y - 1) || edge(x - 1, y);
      const dark = edge(x, y + 1) || edge(x + 1, y);
      add.push([i, lit && !dark ? 1.4 : dark && !lit ? -1.2 : 0]);
    }
  });
  for (const [i, v] of add) t.tone[i] += v * by;
  return t;
}
/** An icon from rows of letters, centered, then given relief. */
export function icon(text, key, { by = 1, after } = {}) {
  const list = Array.isArray(text) ? text : rows(text);
  const t = blank();
  const w = Math.max(...list.map((r) => r.length));
  t.art(list, key, Math.floor((16 - w) / 2), Math.floor((16 - list.length) / 2));
  relief(t, by);
  return after ? (after(t) ?? t) : t;
}
/** A round or egg-shaped icon; test(x, y) gives how far out a pixel is, 1 being the rim. */
export function round(color, { cx = 7.5, cy = 7.5, rx = 6, ry = rx, egg = 0, t = blank() } = {}) {
  t.each((x, y) => {
    const v = (y - cy) / ry;
    const u = (x - cx) / (rx * (1 + egg * v));
    if (u * u + v * v <= 1.02) t.dot(x, y, color, u + v < -0.5 ? 1.2 : u + v > 0.7 ? -1.2 : 0);
  });
  return t;
}
