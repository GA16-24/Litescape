// Sign text: every sign's front text painted once into one canvas, and one mesh of quads on the visible signs, so a
// build with hundreds of signs costs one draw call. Letters come from the game's font sheet, the rest from the browser.

const PX = 2; // canvas pixels per font pixel
const WIDTH = 2048;
const MAX_HEIGHT = 4096;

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

/** A line in white on its own canvas: font sheet letters where it has them, the browser's font for everything else. */
function paintLine(g, text, sheet, adv, x0, y0) {
  const cw = sheet ? sheet.width / 16 : 0,
    ch = sheet ? sheet.height / 16 : 0;
  g.font = `${8 * PX}px sans-serif`;
  g.textBaseline = 'top';
  g.fillStyle = '#fff';
  const width = [...text].reduce((w, c) => w + (adv?.get(c.codePointAt(0)) ?? g.measureText(c).width / PX + 1), 0);
  let x = x0 - width / 2;
  for (const c of text) {
    const code = c.codePointAt(0);
    if (adv?.has(code)) {
      g.drawImage(sheet, (code % 16) * cw, Math.floor(code / 16) * ch, cw, ch, x * PX, y0 * PX, 8 * PX, 8 * PX);
      x += adv.get(code);
    } else {
      g.fillText(c, x * PX, y0 * PX);
      x += g.measureText(c).width / PX + 1;
    }
  }
}

const hex = (c) => `#${c.toString(16).padStart(6, '0')}`;

/** One sign's text, [color, outline or -1, 4 lines], on a w × 4·line font-pixel canvas the way SignRenderer lays it out. */
function paintSign(sign, w, line, sheet, adv) {
  const [color, outline, ...lines] = sign;
  const mask = document.createElement('canvas');
  mask.width = w * PX;
  mask.height = 4 * line * PX;
  const m = mask.getContext('2d');
  m.imageSmoothingEnabled = false;
  lines.forEach((text, k) => {
    paintLine(m, text, sheet, adv, w / 2, k * line);
  });
  const tinted = (c) => {
    const t = document.createElement('canvas');
    t.width = mask.width;
    t.height = mask.height;
    const g = t.getContext('2d');
    g.drawImage(mask, 0, 0);
    g.globalCompositeOperation = 'source-in';
    g.fillStyle = hex(c);
    g.fillRect(0, 0, t.width, t.height);
    return t;
  };
  const out = document.createElement('canvas');
  out.width = mask.width;
  out.height = mask.height;
  const g = out.getContext('2d');
  if (outline >= 0) {
    const o = tinted(outline);
    for (const [dx, dy] of [-1, 0, 1].flatMap((a) => [-1, 0, 1].map((b) => [a, b])))
      if (dx || dy) g.drawImage(o, dx * PX, dy * PX);
  }
  g.drawImage(tinted(color), 0, 0);
  return out;
}

/**
 * The view's sign text on one canvas. Returns { canvas, slots } where slots maps a block index to its text's
 * [u0, v0, u1, v1] (v from the canvas top), or null when the view has no signs with text.
 */
export function signAtlas(data, sheet) {
  if (!data.signs) return null;
  const adv = sheet ? advances(sheet) : null;
  const [sx, , sz] = data.size;
  const painted = new Map(); // same text, colors and size -> its rect in px
  const wanted = [];
  for (const [key, sign] of Object.entries(data.signs)) {
    const [x, y, z] = key.split(',').map((v, k) => v - data.origin[k]);
    if (!(x >= 0 && y >= 0 && z >= 0 && x < sx && y < data.size[1] && z < sz)) continue;
    const i = (y * sz + z) * sx + x;
    const e = data.palette[data.blocks16[i]];
    if (!e?.sign) continue;
    wanted.push([i, JSON.stringify([sign, e.sign[12], e.sign[13]]), sign, e.sign[12], e.sign[13]]);
  }
  if (!wanted.length) return null;
  const canvas = document.createElement('canvas');
  const pages = [];
  let x = 0,
    y = 0,
    row = 0;
  for (const [, key, sign, w, line] of wanted) {
    if (painted.has(key)) continue;
    const pw = w * PX,
      ph = 4 * line * PX;
    if (x + pw > WIDTH) [x, y, row] = [0, y + row, 0];
    // shortcut: text past a 2048×4096 canvas (about 550 different signs) isn't drawn; page it if builds need more.
    if (y + ph > MAX_HEIGHT) break;
    painted.set(key, [x, y, pw, ph]);
    pages.push([x, y, paintSign(sign, w, line, sheet, adv)]);
    x += pw;
    row = Math.max(row, ph);
  }
  canvas.width = WIDTH;
  canvas.height = y + row;
  const g = canvas.getContext('2d');
  for (const [px, py, c] of pages) g.drawImage(c, px, py);
  const slots = new Map();
  for (const [i, key] of wanted) {
    const r = painted.get(key);
    if (r) slots.set(i, [r[0] / WIDTH, r[1] / canvas.height, (r[0] + r[2]) / WIDTH, (r[1] + r[3]) / canvas.height]);
  }
  return { canvas, slots };
}

/** Quads for the signs that are shown (vis 1), as { pos, uv, pid, idx } arrays for one mesh; null when none are. */
export function signQuads(data, slots, vis) {
  const [sx, , sz] = data.size;
  const pos = [],
    uv = [],
    pid = [],
    idx = [];
  for (const [i, [u0, v0, u1, v1]] of slots) {
    if (vis[i] !== 1) continue;
    const e = data.palette[data.blocks16[i]],
      c = e.sign;
    const x = i % sx,
      z = Math.floor(i / sx) % sz,
      y = Math.floor(i / (sx * sz));
    const n = pos.length / 3;
    for (let k = 0; k < 4; k++) pos.push(x + c[k * 3], y + c[k * 3 + 1], z + c[k * 3 + 2]);
    // Corners run top left, bottom left, bottom right, top right; uv's v counts up from the canvas bottom.
    uv.push(u0, 1 - v0, u0, 1 - v1, u1, 1 - v1, u1, 1 - v0);
    pid.push(e.mid, e.mid, e.mid, e.mid); // its material, so highlighting another one dims the text with its sign
    idx.push(n, n + 1, n + 2, n, n + 2, n + 3);
  }
  if (!idx.length) return null;
  return {
    pos: new Float32Array(pos),
    uv: new Float32Array(uv),
    pid: new Float32Array(pid),
    idx: new Uint32Array(idx),
  };
}
