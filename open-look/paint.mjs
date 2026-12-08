// Colors, tones and pixels. A picture is painted as tones of a few colors; each color's ramp turns tones into shades,
// so one set of rules (cool shadows, warm lights, light from the top left) holds for every texture.
import { crc32, deflateSync } from 'node:zlib';

export const hex = (s) => [0, 2, 4].map((i) => Number.parseInt(s.slice(i, i + 2), 16));
export const toHex = (rgb) =>
  rgb
    .map((v) =>
      Math.round(Math.max(0, Math.min(255, v)))
        .toString(16)
        .padStart(2, '0'),
    )
    .join('');
const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));

/** sRGB 0-255 to OKLab, and back. */
export function toLab(rgb) {
  const [r, g, b] = rgb.map((v) => (v / 255 <= 0.04045 ? v / 255 / 12.92 : ((v / 255 + 0.055) / 1.055) ** 2.4));
  const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b);
  const m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b);
  const s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
  return [
    0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s,
    1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s,
    0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s,
  ];
}
export function fromLab([L, a, b]) {
  const l = (L + 0.3963377774 * a + 0.2158037573 * b) ** 3;
  const m = (L - 0.1055613458 * a - 0.0638541728 * b) ** 3;
  const s = (L - 0.0894841775 * a - 1.291485548 * b) ** 3;
  return [
    4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s,
    -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s,
    -0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s,
  ].map((v) => clamp(v <= 0.0031308 ? v * 12.92 : 1.055 * v ** (1 / 2.4) - 0.055, 0, 1) * 255);
}
export const mix = (a, b, t) => {
  const p = toLab(hex(a));
  const q = toLab(hex(b));
  return toHex(fromLab(p.map((v, i) => v + (q[i] - v) * t)));
};

const VIOLET = (-75 * Math.PI) / 180;
const YELLOW = (95 * Math.PI) / 180;
/** The shade of a color a number of tones lighter (or, negative, darker). Shadows lean violet, lights lean yellow. */
export function shade(color, tone, contrast = 1) {
  const [L, a, b] = toLab(hex(color));
  const c = Math.hypot(a, b);
  const to = tone < 0 ? VIOLET : YELLOW;
  const h = Math.atan2(b, a);
  const turn = Math.atan2(Math.sin(to - h), Math.cos(to - h));
  const bend = clamp(turn, -0.05 * Math.abs(tone), 0.05 * Math.abs(tone)) * contrast;
  const c2 = c * (1 - 0.025 * tone * contrast);
  const neutral = 0.0016 * tone * contrast; // a grey has no hue to turn, so it gets a little of one
  return fromLab([L + 0.036 * tone * contrast, Math.cos(h + bend) * c2, Math.sin(h + bend) * c2 + neutral]);
}

/** A repeatable random source for a name: calling it gives 0..1. */
export function dice(name) {
  let s = 2166136261;
  for (const ch of name) s = Math.imul(s ^ ch.codePointAt(0), 16777619);
  const roll = () => {
    s = (s + 0x6d2b79f5) | 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  roll.int = (lo, hi) => lo + Math.floor(roll() * (hi - lo + 1));
  roll.pick = (list) => list[Math.floor(roll() * list.length)];
  roll.shuffle = (list) => {
    const out = [...list];
    for (let i = out.length - 1; i > 0; i--) {
      const j = Math.floor(roll() * (i + 1));
      [out[i], out[j]] = [out[j], out[i]];
    }
    return out;
  };
  return roll;
}

/** Smooth noise that tiles: w x h values in -1..1 with fx x fy bumps. */
export function noise(roll, w, h, fx, fy) {
  const grid = Array.from({ length: fx * fy }, () => roll() * 2 - 1);
  const ease = (t) => t * t * (3 - 2 * t);
  return Float32Array.from({ length: w * h }, (_, i) => {
    const x = ((i % w) * fx) / w;
    const y = (Math.floor(i / w) * fy) / h;
    const [x0, y0, u, v] = [Math.floor(x), Math.floor(y), ease(x % 1), ease(y % 1)];
    const g = (gx, gy) => grid[(gy % fy) * fx + (gx % fx)];
    return (g(x0, y0) * (1 - u) + g(x0 + 1, y0) * u) * (1 - v) + (g(x0, y0 + 1) * (1 - u) + g(x0 + 1, y0 + 1) * u) * v;
  });
}

/** n evenly spread cells that tile: for each pixel its cell and how far inside that cell it is (0 at the border). */
export function cells(roll, w, h, n, stretch = 1) {
  const gap = (ax, ay, bx, by) => {
    const dx = Math.abs(ax - bx);
    const dy = Math.abs(ay - by);
    return Math.hypot(Math.min(dx, w - dx) / stretch, Math.min(dy, h - dy));
  };
  const at = [];
  while (at.length < n) {
    let best = null;
    for (let k = 0; k < 12; k++) {
      const p = [roll() * w, roll() * h];
      const d = at.length ? Math.min(...at.map((q) => gap(...p, ...q))) : 1;
      if (!best || d > best[2]) best = [...p, d];
    }
    at.push(best.slice(0, 2));
  }
  const cell = new Uint8Array(w * h);
  const inside = new Float32Array(w * h);
  for (let i = 0; i < w * h; i++) {
    const d = at.map((p) => gap((i % w) + 0.5, Math.floor(i / w) + 0.5, ...p));
    const order = d.map((v, k) => [v, k]).sort((p, q) => p[0] - q[0]);
    cell[i] = order[0][1];
    inside[i] = order[1][0] - order[0][0];
  }
  return { cell, inside, n };
}

/** A picture in the making: each pixel has a color (0: see-through) and a tone. Coordinates wrap around its edges. */
export class Tile {
  constructor(w = 16, h = w) {
    this.w = w;
    this.h = h;
    this.tone = new Float32Array(w * h);
    this.ink = new Uint8Array(w * h);
    this.inks = [null];
    this.alpha = [0];
    this.contrast = 1;
    this.settle = true;
  }
  i(x, y) {
    return (((y % this.h) + this.h) % this.h) * this.w + (((x % this.w) + this.w) % this.w);
  }
  has(x, y) {
    return x >= 0 && y >= 0 && x < this.w && y < this.h;
  }
  /** The number of a color on this tile. Alpha 255 is solid. */
  dye(color, alpha = 255) {
    let k = this.inks.findIndex((c, n) => c === color && this.alpha[n] === alpha);
    if (k < 0) {
      k = this.inks.push(color) - 1;
      this.alpha.push(alpha);
    }
    return k;
  }
  /** Sets a pixel; outside the tile it's dropped. */
  dot(x, y, color, tone = 0, alpha = 255) {
    if (!this.has(x, y)) return this;
    const i = this.i(x, y);
    this.ink[i] = this.dye(color, alpha);
    this.tone[i] = tone;
    return this;
  }
  rect(x, y, w, h, color, tone = 0, alpha = 255) {
    for (let j = y; j < y + h; j++) for (let k = x; k < x + w; k++) this.dot(k, j, color, tone, alpha);
    return this;
  }
  fill(color, tone = 0, alpha = 255) {
    return this.rect(0, 0, this.w, this.h, color, tone, alpha);
  }
  clear(x, y, w = 1, h = 1) {
    for (let j = y; j < y + h; j++) for (let k = x; k < x + w; k++) if (this.has(k, j)) this.ink[this.i(k, j)] = 0;
    return this;
  }
  /** Makes pixels lighter or darker. Wraps, so strokes cross the tile's edge. */
  lift(x, y, by, w = 1, h = 1) {
    for (let j = y; j < y + h; j++) for (let k = x; k < x + w; k++) this.tone[this.i(k, j)] += by;
    return this;
  }
  each(fn) {
    for (let y = 0; y < this.h; y++) for (let x = 0; x < this.w; x++) fn(x, y, this.i(x, y));
    return this;
  }
  solid(x, y) {
    return this.has(x, y) && this.ink[this.i(x, y)] > 0;
  }
  /** Draws rows of characters. key: character -> color, or [color, tone, alpha]; other characters stay as they are. */
  art(rows, key, x0 = 0, y0 = 0) {
    rows.forEach((row, y) => {
      [...row].forEach((ch, x) => {
        const k = key[ch];
        if (k === null) this.clear(x0 + x, y0 + y);
        else if (k) this.dot(x0 + x, y0 + y, ...(Array.isArray(k) ? k : [k]));
      });
    });
    return this;
  }
  /** Copies another tile's painted pixels onto this one. */
  paste(from, x0 = 0, y0 = 0, { x = 0, y = 0, w = from.w, h = from.h, flipX = false, flipY = false, tone = 0 } = {}) {
    for (let j = 0; j < h; j++)
      for (let k = 0; k < w; k++) {
        const s = from.i(x + (flipX ? w - 1 - k : k), y + (flipY ? h - 1 - j : j));
        if (from.ink[s]) this.dot(x0 + k, y0 + j, from.inks[from.ink[s]], from.tone[s] + tone, from.alpha[from.ink[s]]);
      }
    return this;
  }
  copy() {
    const out = new Tile(this.w, this.h).paste(this);
    out.contrast = this.contrast;
    out.settle = this.settle;
    return out;
  }
  /** A light top-left edge and a dark bottom-right one around a rectangle. */
  bevel(x = 0, y = 0, w = this.w, h = this.h, light = 1.5, dark = -2) {
    this.lift(x, y, light, w - 1, 1).lift(x, y + 1, light, 1, h - 2);
    return this.lift(x, y + h - 1, dark, w, 1).lift(x + w - 1, y, dark, 1, h - 1);
  }
  /** RGBA bytes. Tones are rounded to whole steps, then shifted so each color comes out on average as it was named. */
  rgba() {
    const sum = this.inks.map(() => [0, 0]);
    this.each((_x, _y, i) => {
      sum[this.ink[i]][0] += Math.round(this.tone[i]);
      sum[this.ink[i]][1]++;
    });
    const mean = sum.map(([s, n]) => (this.settle && n > 15 ? s / n : 0));
    const made = new Map();
    const out = new Uint8Array(this.w * this.h * 4);
    this.each((_x, _y, i) => {
      const k = this.ink[i];
      if (!k) return;
      const t = Math.round(this.tone[i]) - mean[k];
      const key = k * 1000 + t;
      if (!made.has(key)) made.set(key, shade(this.inks[k], t, this.contrast).map(Math.round));
      out.set(made.get(key), i * 4);
      out[i * 4 + 3] = this.alpha[k];
    });
    return out;
  }
}

/** An RGBA picture as PNG bytes: a palette when it has at most 256 colors, as nearly all do. */
export function png(rgba, w, h) {
  const colors = new Map();
  const px = new Uint32Array(rgba.buffer, rgba.byteOffset, w * h);
  for (const p of px) if (!colors.has(p)) colors.set(p, colors.size);
  const small = colors.size <= 256;
  const raw = Buffer.alloc(h * (1 + w * (small ? 1 : 4)));
  for (let y = 0; y < h; y++) {
    if (small) for (let x = 0; x < w; x++) raw[y * (w + 1) + 1 + x] = colors.get(px[y * w + x]);
    else Buffer.from(rgba.buffer, rgba.byteOffset + y * w * 4, w * 4).copy(raw, y * (w * 4 + 1) + 1);
  }
  const chunk = (type, data) => {
    const body = Buffer.concat([Buffer.from(type), data]);
    const out = Buffer.alloc(body.length + 8);
    out.writeUInt32BE(data.length);
    body.copy(out, 4);
    out.writeUInt32BE(crc32(body), body.length + 4);
    return out;
  };
  const head = Buffer.alloc(13);
  head.writeUInt32BE(w);
  head.writeUInt32BE(h, 4);
  head.set([8, small ? 3 : 6], 8);
  const parts = [Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', head)];
  if (small) {
    const list = [...colors.keys()].map((p) => [p & 255, (p >> 8) & 255, (p >> 16) & 255, p >>> 24]);
    parts.push(chunk('PLTE', Buffer.from(list.flatMap((c) => c.slice(0, 3)))));
    if (list.some((c) => c[3] < 255)) parts.push(chunk('tRNS', Buffer.from(list.map((c) => c[3]))));
  }
  return Buffer.concat([...parts, chunk('IDAT', deflateSync(raw, { level: 9 })), chunk('IEND', Buffer.alloc(0))]);
}
