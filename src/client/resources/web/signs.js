// Sign text: both sides of every sign painted once into one canvas, which goes into the block atlas, and quads the mesher
// draws with each sign. Letters come from the game's font sheet, the rest from the browser.

import { blockAt } from './sections.js';

const PX = 1; // canvas pixels per font pixel: the game's own, so text far away looks as it does in game
const WIDTH = 2048;

/** Advance in font pixels of each character the sheet has (32 to 126), measured from its pixels as the game does. */
function advances(sheet) {
  const c = document.createElement('canvas');
  c.width = sheet.width;
  c.height = sheet.height;
  const g = c.getContext('2d', { willReadFrequently: true });
  g.drawImage(sheet, 0, 0);
  const cw = sheet.width / 16,
    ch = sheet.height / 16;
  const out = new Map([[32, 4]]);
  for (let code = 33; code < 127; code++) {
    const a = g.getImageData((code % 16) * cw, Math.floor(code / 16) * ch, cw, ch).data;
    let last = -1;
    for (let x = 0; x < cw; x++) for (let y = 0; y < ch; y++) if (a[(y * cw + x) * 4 + 3]) last = Math.max(last, x);
    out.set(code, last < 0 ? 0 : Math.round(((last + 1) * 8) / cw) + 1);
  }
  return out;
}

const hex = (c) => `#${c.toString(16).padStart(6, '0')}`;
const BOLD = 1,
  ITALIC = 2,
  UNDERLINE = 4,
  STRIKE = 8,
  OBFUSCATED = 16;

/**
 * The font sheet in one color, at the size glyphs are drawn (8 canvas pixels a glyph, whatever the pack's resolution),
 * kept for the 32 colors used last: gradient text can have a color per letter.
 */
function tinter(sheet) {
  const made = new Map();
  return (color) => {
    if (!sheet) return null;
    const kept = made.get(color);
    made.delete(color); // back to the end of the Map's order, so the oldest is the least recently used
    if (kept) made.set(color, kept);
    else {
      if (made.size === 32) made.delete(made.keys().next().value);
      const c = document.createElement('canvas');
      c.width = c.height = 16 * 8 * PX;
      const g = c.getContext('2d');
      g.imageSmoothingEnabled = false;
      g.drawImage(sheet, 0, 0, c.width, c.height);
      g.globalCompositeOperation = 'source-in';
      g.fillStyle = hex(color);
      g.fillRect(0, 0, c.width, c.height);
      made.set(color, c);
    }
    return made.get(color);
  };
}

/**
 * Draws one line, [[text, color or -1, style], ...], centred at x0 with its top at y0 (font pixels), as the game's Font
 * does: sheet letters where it has them, the browser's font for the rest, bold drawn twice, italic sheared.
 */
function paintLine(g, line, n, base, x0, y0, adv, tinted, only) {
  g.font = `${8 * PX}px sans-serif`;
  g.textBaseline = 'top';
  const glyphs = [];
  let seed = line.reduce((a, [t]) => (a * 31 + t.length) % 0x7fffffff, 7 + n); // per line, the same for its outline
  for (const [text, color, style] of line)
    for (const ch of text) {
      let code = ch.codePointAt(0);
      if (style & OBFUSCATED && adv && code !== 32) {
        // Random letters as wide as the "?"s the mod sends in their place, like the game's obfuscated text.
        const same = [...adv.keys()].filter((k) => k > 32 && adv.get(k) === (adv.get(code) ?? 6));
        seed = (Math.imul(seed, 1103515245) + 12345) & 0x7fffffff;
        if (same.length) code = same[seed % same.length];
      }
      const w = (adv?.get(code) ?? g.measureText(String.fromCodePoint(code)).width / PX + 1) + (style & BOLD ? 1 : 0);
      glyphs.push([code, only ?? (color >= 0 ? color : base), style, w]);
    }
  let x = x0 - glyphs.reduce((a, c) => a + c[3], 0) / 2;
  const cw = 8 * PX; // a glyph's cell in the tinted sheet
  for (const [code, color, style, w] of glyphs) {
    for (const dx of style & BOLD ? [0, 1] : [0]) {
      g.save();
      g.translate((x + dx) * PX, (y0 + 8) * PX);
      if (style & ITALIC) g.transform(1, 0, -0.25, 1, -PX, 0); // like the game: top a pixel right, bottom a pixel left
      if (adv?.has(code))
        g.drawImage(tinted(color), (code % 16) * cw, Math.floor(code / 16) * cw, cw, cw, 0, -8 * PX, 8 * PX, 8 * PX);
      else {
        g.fillStyle = hex(color);
        g.fillText(String.fromCodePoint(code), 0, -8 * PX);
      }
      g.restore();
    }
    g.fillStyle = hex(color);
    if (style & UNDERLINE) g.fillRect((x - 1) * PX, (y0 + 8) * PX, (w + 1) * PX, PX);
    // The game's bar is at 3.5 to 4.5, which a 1-pixel canvas can only draw from 4 (a scaled one exactly).
    const strike = Math.round((y0 + 3.5) * g.getTransform().a) / g.getTransform().a;
    if (style & STRIKE) g.fillRect((x - 1) * PX, strike * PX, (w + 1) * PX, PX);
    x += w;
  }
}

/** One side, [color, outline or -1, 4 lines], on a w × 4·line font-pixel canvas the way SignRenderer lays it out. */
function paintSide(side, w, line, adv, tinted, scale) {
  const [color, outline, ...lines] = side;
  const out = document.createElement('canvas');
  out.width = w * PX * scale;
  out.height = 4 * line * PX * scale;
  const g = out.getContext('2d');
  g.imageSmoothingEnabled = false;
  g.scale(scale, scale);
  if (outline >= 0)
    for (const [dx, dy] of [-1, 0, 1].flatMap((a) => [-1, 0, 1].map((b) => [a, b])))
      if (dx || dy)
        lines.forEach((l, k) => {
          paintLine(g, l, k, color, w / 2 + dx, k * line + dy, adv, tinted, outline);
        });
  lines.forEach((l, k) => {
    paintLine(g, l, k, color, w / 2, k * line, adv, tinted);
  });
  return out;
}

/**
 * The view's sign text on one canvas. Returns { canvas, slots } where slots maps a block index to its front's and back's
 * [u0, v0, u1, v1 (v from the canvas top), glows] or null each, or null when the view has no signs with text.
 */
export function signAtlas(data, sheet, maxHeight) {
  if (!data.signs) return null;
  const adv = sheet ? advances(sheet) : null;
  const tinted = tinter(sheet);
  const [sx, , sz] = data.size;
  const painted = new Map(); // same text, colors and size -> its rect in px
  const wanted = []; // [block index, side 0 or 1, key, side's text, width, line height]
  for (const [key, sign] of Object.entries(data.signs)) {
    const [x, y, z] = key.split(',').map((v, k) => v - data.origin[k]);
    if (!(x >= 0 && y >= 0 && z >= 0 && x < sx && y < data.size[1] && z < sz)) continue;
    const i = (y * sz + z) * sx + x;
    const e = data.palette[blockAt(data.sec, i)];
    if (!e?.sign) continue;
    const [w, line] = [e.sign[24], e.sign[25]];
    sign.forEach((side, k) => {
      if (side) wanted.push([i, k, JSON.stringify([side, w, line]), side, w, line]);
    });
  }
  if (!wanted.length) return null;
  // The browser's font is drawn for what the sheet lacks (accents, CJK); its strokes need twice the pixels, as the game
  // draws those from a 16-pixel font.
  const scaleOf = (side) =>
    side.slice(2).some((l) => l.some(([t]) => [...t].some((c) => !adv?.has(c.codePointAt(0))))) ? 2 : 1;
  const pages = [];
  let x = 0,
    y = 0,
    row = 0;
  for (const [, , key, side, w, line] of wanted) {
    if (painted.has(key)) continue;
    const scale = scaleOf(side);
    const pw = w * PX * scale,
      ph = 4 * line * PX * scale;
    if (x + pw > WIDTH) [x, y, row] = [0, y + row, 0];
    // shortcut: text past maxHeight (what the atlas has room for; 2048 holds ~1,100 sides) isn't drawn; page it if needed.
    if (y + ph > maxHeight) break;
    painted.set(key, [x, y, pw, ph]);
    pages.push([x, y, paintSide(side, w, line, adv, tinted, scale)]);
    x += pw;
    row = Math.max(row, ph);
  }
  if (!pages.length) return null; // no room at all
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(...pages.map(([px, , c]) => px + c.width));
  canvas.height = y + row;
  const g = canvas.getContext('2d');
  for (const [px, py, c] of pages) g.drawImage(c, px, py);
  const slots = new Map();
  for (const [i, k, key, side] of wanted) {
    const r = painted.get(key);
    if (!r) continue;
    if (!slots.has(i)) slots.set(i, [null, null]);
    const glow = side[1] >= 0; // it has an outline
    const W = canvas.width,
      H = canvas.height;
    slots.get(i)[k] = [r[0] / W, r[1] / H, (r[0] + r[2]) / W, (r[1] + r[3]) / H, glow];
  }
  return { canvas, slots };
}

/**
 * The signs' text as quads in the palette's format (texture index `tex`, the canvas signAtlas made), by block index,
 * for the mesher to draw with the block: one atlas and draw for blocks and text, in the plain and the shader-pack view.
 */
export function signQuads(data, slots, tex) {
  const out = new Map();
  for (const [i, sides] of slots) {
    const c = data.palette[blockAt(data.sec, i)].sign;
    const q = [];
    sides.forEach((r, side) => {
      if (!r) return;
      const [u0, v0, u1, v1, glow] = r;
      // Cutout, never culled (-2 also glows: GLOW in mesher.js, a classic worker that can't import it), shaded as up.
      // Corners run top left, bottom left, bottom right, top right, as the slot's (v from the canvas top, like the atlas).
      q.push(tex, glow ? -2 : -1, -1, 1, 1);
      const uv = [u0, v0, u0, v1, u1, v1, u1, v0];
      for (let k = 0; k < 4; k++)
        q.push(...c.slice(side * 12 + k * 3, side * 12 + k * 3 + 3), uv[k * 2], uv[k * 2 + 1]);
    });
    if (q.length) out.set(i, Float32Array.from(q));
  }
  return out;
}
