// Block entities the viewer draws from a schematic file: sign text, banner patterns and pot sherds, in the shapes the
// mod sends (Lit.java's "signs" and "layers"). Everything here comes from an untrusted file.

const compound = (v) => v !== null && typeof v === 'object' && !Array.isArray(v) && !(v instanceof Uint8Array);
// No part made of dots alone: patterns become texture addresses, which mustn't climb out of tex/.
const ID = /^(?!\.+:)[a-z0-9_.-]{1,64}:(?!(?:.*\/)?\.+(?:\/|$))[a-z0-9_./-]{1,128}$/;
const idOf = (v) => (typeof v !== 'string' ? '' : v.includes(':') ? v : `minecraft:${v}`);

// DyeColor's texture diffuse color (a banner layer's tint) and text color (a sign's), by name. The tables have no
// prototype, so a name like "constructor" finds nothing.
const DYES = {
  __proto__: null,
  white: [0xf9fffe, 0xffffff],
  orange: [0xf9801d, 0xff681f],
  magenta: [0xc74ebd, 0xff00ff],
  light_blue: [0x3ab3da, 0x9ac0cd],
  yellow: [0xfed83d, 0xffff00],
  lime: [0x80c71f, 0xbfff00],
  pink: [0xf38baa, 0xff69b4],
  gray: [0x474f52, 0x808080],
  light_gray: [0x9d9d97, 0xd3d3d3],
  cyan: [0x169c9c, 0x00ffff],
  purple: [0x8932b8, 0xa020f0],
  blue: [0x3c44aa, 0x0000ff],
  brown: [0x835432, 0x8b4513],
  green: [0x5e7c16, 0x00ff00],
  red: [0xb02e26, 0xff0000],
  black: [0x1d1d21, 0x000000],
};
// Text component colors by name (ChatFormatting).
const CHAT = {
  __proto__: null,
  black: 0x000000,
  dark_blue: 0x0000aa,
  dark_green: 0x00aa00,
  dark_aqua: 0x00aaaa,
  dark_red: 0xaa0000,
  dark_purple: 0xaa00aa,
  gold: 0xffaa00,
  gray: 0xaaaaaa,
  dark_gray: 0x555555,
  blue: 0x5555ff,
  green: 0x55ff55,
  aqua: 0x55ffff,
  red: 0xff5555,
  light_purple: 0xff55ff,
  yellow: 0xffff55,
  white: 0xffffff,
};
const STYLES = ['bold', 'italic', 'underlined', 'strikethrough', 'obfuscated']; // style bits 1, 2, 4, 8, 16
// "§" codes: 0 to f set a color and clear the styles, as in the game; k to o add a style.
const CODES = {
  __proto__: null,
  ...Object.fromEntries(Object.keys(CHAT).map((name, n) => [n.toString(16), () => ({ color: name })])),
  k: (st) => ({ ...st, obfuscated: true }),
  l: (st) => ({ ...st, bold: true }),
  m: (st) => ({ ...st, strikethrough: true }),
  n: (st) => ({ ...st, underlined: true }),
  o: (st) => ({ ...st, italic: true }),
};

// A file keeps at most this many signs and banners or pots, more than the viewer's text canvas holds, so one with
// millions of them can't fill the app's memory.
const MAX_SIGNS = 2048,
  MAX_LAYERED = 16384;
const MAX_READ = 65536; // signs and thousands of letters read to find those with text: a blank one takes as long
// Each kind of pattern and sherd is a texture to download. The game has under 70.
const MAX_PATTERNS = 256;
// Characters and differently styled runs a line keeps: a sign shows 90 font pixels of it, the narrowest letter takes 2.
const MAX_LINE = 96,
  MAX_RUNS = 32;

/** blockEntityOf for one file, which keeps its first MAX_SIGNS signs and MAX_LAYERED banners and pots. */
export function blockEntityReader() {
  let signs = 0,
    read = 0,
    layered = 0;
  const patterns = new Set();
  const known = ([, id]) => patterns.has(id) || (patterns.size < MAX_PATTERNS && patterns.add(id));
  return (e) => {
    read += textSize(e);
    const out = blockEntityOf(e, signs < MAX_SIGNS && read <= MAX_READ, layered < MAX_LAYERED);
    if (out?.sign) signs++;
    if (out?.layers) {
      out.layers = out.layers.filter(known);
      if (out.layers.length) layered++;
      else delete out.layers;
    }
    return out?.sign || out?.layers ? out : null;
  };
}

const tagsOf = (e) => (compound(e.Data) ? e.Data : e);
/** What reading the block entity's text counts toward MAX_READ. */
function textSize(e) {
  if (!compound(e)) return 0;
  const { front_text, back_text, Text1, Text2, Text3, Text4 } = tagsOf(e);
  const sides = [front_text?.messages, back_text?.messages, [Text1, Text2, Text3, Text4]].filter(Array.isArray);
  const lines = sides.flat().filter((l) => l !== undefined);
  return lines.length && 1 + lines.reduce((n, l) => n + (l?.length || 0), 0) / 1024;
}

/**
 * A block entity from any of the three formats as { pos, sign, layers }, or null when it has none of them. Litematica
 * lists x, y, z beside the tags; Sponge a Pos with the tags at the top (version 2) or under Data (version 3).
 */
export function blockEntityOf(e, withSign = true, withLayers = true) {
  if (!compound(e)) return null;
  const tag = tagsOf(e);
  const pos = Array.isArray(e.Pos) ? [...e.Pos] : [e.x, e.y, e.z];
  if (pos.length !== 3 || !pos.every(Number.isInteger)) return null;
  const sign = withSign && signOf(tag),
    layers = withLayers && layersOf(tag);
  return sign || layers ? { pos, ...(sign && { sign }), ...(layers && { layers }) } : null;
}

/** [front, back] as Lit.sign sends them, or null when both are blank. Signs from before 1.20 have one side. */
function signOf(tag) {
  const front = compound(tag.front_text)
    ? tag.front_text
    : 'Text1' in tag && {
        messages: [tag.Text1, tag.Text2, tag.Text3, tag.Text4],
        color: tag.Color,
        has_glowing_text: tag.GlowingText,
      };
  const out = [side(front), side(tag.back_text)];
  return out[0] || out[1] ? out : null;
}

/** One side as [text color, outline or -1, 4 lines of segments], colored as SignRenderer colors it. */
function side(s) {
  if (!compound(s) || !Array.isArray(s.messages)) return null;
  const color = DYES[s.color]?.[1] ?? 0;
  const glow = !!s.has_glowing_text;
  const dark =
    glow && color === 0
      ? 0xf0ebcc
      : [16, 8, 0].reduce((c, sh) => c | (Math.trunc(((color >> sh) & 255) * 0.4) << sh), 0);
  // Before 1.21.5 every line is JSON text; after, a line typed as "[1]" is those three letters, and an empty one isn't JSON.
  const json = s.messages.every((m) => typeof m === 'string' && isJson(m));
  const lines = [0, 1, 2, 3].map((i) => segments(s.messages[i], json));
  if (lines.every((l) => l.every(([text]) => !text.trim()))) return null;
  return [glow ? color : dark, glow ? dark : -1, ...lines];
}

function isJson(s) {
  try {
    JSON.parse(s);
    return true;
  } catch {
    return false;
  }
}

/**
 * A line as [[text, color or -1, style bits], ...]: a plain string, JSON text (before 1.21.5, when `json`) or a
 * component compound. Obfuscated letters become "?"s, as the mod sends them.
 */
export function segments(line, json = false) {
  const out = [];
  let left = MAX_LINE;
  const walk = (c, style, depth) => {
    if (depth > 16 || out.length >= MAX_RUNS || left <= 0) return;
    if (typeof c === 'number' || typeof c === 'boolean') c = String(c); // as the game's JSON reader shows them
    if (typeof c === 'string') {
      if (depth === 0 && json) return walk(JSON.parse(c), style, 1);
      // Old "§" codes inside the text set the color or a style; §r goes back to the text's own style. A lone § at the
      // end is dropped, as the game drops it.
      let st = style;
      for (let part of c.slice(0, 1024).replace(/§$/u, '').split(/(§.)/u)) {
        const code = /^§(.)$/u.exec(part)?.[1]?.toLowerCase();
        if (code !== undefined) {
          st = code === 'r' ? style : (CODES[code]?.(st) ?? st);
          continue;
        }
        part = [...part].slice(0, left).join('');
        if (!part) continue;
        const text = st.obfuscated ? [...part].map((ch) => (ch === ' ' ? ch : '?')).join('') : part;
        const color = colorOf(st.color),
          bits = STYLES.reduce((b, k, n) => b | (st[k] ? 1 << n : 0), 0);
        // Runs in the same style join, as Lit.segment joins them.
        const last = out.at(-1);
        if (last?.[1] === color && last[2] === bits) last[0] += text;
        else if (out.length < MAX_RUNS) out.push([text, color, bits]);
        else break;
        left -= [...part].length;
      }
      return;
    }
    if (Array.isArray(c)) {
      for (const x of c) walk(x, style, depth + 1);
      return;
    }
    if (!compound(c)) return;
    const next = { ...style };
    for (const k of ['color', ...STYLES]) if (k in c) next[k] = c[k] === 'false' ? false : c[k];
    // A list that mixed plain and styled lines wraps each plain one as {"": text}.
    const text = c.text ?? c[''];
    if (typeof text === 'string' || typeof text === 'number') walk(String(text), next, depth + 1);
    if (Array.isArray(c.extra)) for (const x of c.extra) walk(x, next, depth + 1);
  };
  walk(line, {}, 0);
  return out;
}

function colorOf(c) {
  if (typeof c !== 'string') return -1;
  if (/^#[0-9a-f]{6}$/i.test(c)) return Number.parseInt(c.slice(1), 16);
  return CHAT[c] ?? -1;
}

/** A banner's patterns over its cloth (part 0) and a pot's sherds on its sides (back, left, right, front: parts 0 to 3). */
function layersOf(tag) {
  const out = [];
  for (const p of Array.isArray(tag.patterns) ? tag.patterns : []) {
    if (out.length === 16) break; // the game's most, counted as it counts them: valid ones
    const id = compound(p) ? idOf(p.pattern) : '';
    if (ID.test(id)) out.push([0, id.replace(':', ':entity/banner/'), DYES[p.color]?.[0] ?? DYES.white[0]]);
  }
  // A list of item ids before 26.3, then a map of side to item (an id, or a compound with one).
  const sherds = tag.sherds;
  ['back', 'left', 'right', 'front'].forEach((name, k) => {
    const v = Array.isArray(sherds) ? sherds[k] : compound(sherds) ? sherds[name] : null;
    const item = idOf(compound(v) ? v.id : v);
    if (ID.test(item) && item.endsWith('_pottery_sherd'))
      out.push([k, item.replace(':', ':entity/decorated_pot/').replace(/_sherd$/, '_pattern'), -1]);
  });
  return out.length ? out : null;
}
