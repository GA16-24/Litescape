// Keeps style.css on the design system (T3 Code's): colors come from the tokens at the top,
// and font sizes and corner radii come from a short scale. Off-scale values like 11.5px text
// or a 7px radius are how a UI drifts into looking "almost right".
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';

const FONT_SIZES = [11, 12, 13, 14, 16, 22, 30]; // 16px for section titles in Settings, as in T3 Code
const RADII = [2, 4, 6, 8, 12, 16]; // 2px only for thin bars and swatches

const raw = readFileSync(new URL('../src/client/resources/web/style.css', import.meta.url), 'utf8');
const css = raw
  .replace(/\/\*[\s\S]*?\*\//g, (c) => c.replace(/[^\n]/g, ' '))
  // the theme blocks define the tokens, so raw colors are expected there
  .replace(/:root[^{]*\{[^}]*\}/g, (b) => b.replace(/[^\n]/g, ' '));
const lines = css.split('\n');

function offenders(re, ok) {
  const out = [];
  lines.forEach((line, i) => {
    for (const m of line.matchAll(re)) if (!ok(m)) out.push(`style.css:${i + 1}: ${line.trim()}`);
  });
  return out;
}

// CSS named colors except white and black
const NAMED =
  'aliceblue|antiquewhite|aqua|aquamarine|azure|beige|bisque|blanchedalmond|blue|blueviolet|brown|burlywood|cadetblue|chartreuse|chocolate|coral|cornflowerblue|cornsilk|crimson|cyan|darkblue|darkcyan|darkgoldenrod|darkgray|darkgreen|darkgrey|darkkhaki|darkmagenta|darkolivegreen|darkorange|darkorchid|darkred|darksalmon|darkseagreen|darkslateblue|darkslategray|darkslategrey|darkturquoise|darkviolet|deeppink|deepskyblue|dimgray|dimgrey|dodgerblue|firebrick|floralwhite|forestgreen|fuchsia|gainsboro|ghostwhite|gold|goldenrod|gray|green|greenyellow|grey|honeydew|hotpink|indianred|indigo|ivory|khaki|lavender|lavenderblush|lawngreen|lemonchiffon|lightblue|lightcoral|lightcyan|lightgoldenrodyellow|lightgray|lightgreen|lightgrey|lightpink|lightsalmon|lightseagreen|lightskyblue|lightslategray|lightslategrey|lightsteelblue|lightyellow|lime|limegreen|linen|magenta|maroon|mediumaquamarine|mediumblue|mediumorchid|mediumpurple|mediumseagreen|mediumslateblue|mediumspringgreen|mediumturquoise|mediumvioletred|midnightblue|mintcream|mistyrose|moccasin|navajowhite|navy|oldlace|olive|olivedrab|orange|orangered|orchid|palegoldenrod|palegreen|paleturquoise|palevioletred|papayawhip|peachpuff|peru|pink|plum|powderblue|purple|rebeccapurple|red|rosybrown|royalblue|saddlebrown|salmon|sandybrown|seagreen|seashell|sienna|silver|skyblue|slateblue|slategray|slategrey|snow|springgreen|steelblue|tan|teal|thistle|tomato|turquoise|violet|wheat|whitesmoke|yellow|yellowgreen';

test('colors come from tokens, apart from plain white and black', () => {
  const neutral = /^(#fff|#ffffff|#000|#000000|rgba?\((0, 0, 0|255, 255, 255)(, [\d.]+)?\))$/i;
  const color = new RegExp(
    `#[0-9a-f]{3,8}\\b|\\b(?:rgba?|hsla?|hwb|lab|lch|oklab|oklch)\\([^)]*\\)|:[^;{]*\\b(?:${NAMED})\\b`,
    'gi',
  );
  // hsl(var(--h) …) picks a hue per player for avatars, so a var() inside a color function is fine
  const ok = (m) => neutral.test(m[0]) || (m[0].startsWith('#') ? false : /^\w+\(.*var\(/.test(m[0]));
  assert.deepEqual(offenders(color, ok), [], 'use a var(--token) from the top of style.css');
});

test('font sizes are on the scale', () => {
  const re = /font-size:\s*([\d.]+)px|font:\s*(?:\d{3}\s+)?([\d.]+)px/g;
  assert.deepEqual(
    offenders(re, (m) => FONT_SIZES.includes(+(m[1] ?? m[2]))),
    [],
    `font sizes: ${FONT_SIZES.join(', ')}px`,
  );
});

test('corner radii are on the scale', () => {
  const re = /border-radius:([^;}]+)/g;
  const ok = (m) =>
    m[1]
      .trim()
      .split(/\s+/)
      .every((v) => v === '0' || v === '50%' || v === 'inherit' || RADII.includes(Number.parseFloat(v)));
  assert.deepEqual(offenders(re, ok), [], `radii: ${RADII.join(', ')}px or 50%`);
});

// WCAG AA: small text needs 4.5:1 against what it sits on. Every text token must reach it on every surface,
// including the hover, active and accent tints laid over a panel, so a palette change can't slip under the bar.
const tokens = (block) => Object.fromEntries([...block.matchAll(/(--[\w-]+):\s*([^;]+);/g)].map((m) => [m[1], m[2]]));
const dark = tokens(raw.match(/^:root \{[^}]*\}/m)[0]);
const light = tokens(raw.match(/:root\[data-theme="light"\] \{[^}]*\}/)[0]);
const rgba = (v) => {
  const h = v.match(/^#([0-9a-f]{3}|[0-9a-f]{6})$/i)?.[1];
  if (h) return [...(h.length === 3 ? [...h].map((c) => c + c) : h.match(/../g))].map((x) => parseInt(x, 16)).concat(1);
  const m = v.match(/^rgba?\(([^)]+)\)$/);
  return m ? m[1].split(',').map(Number).concat(1).slice(0, 4) : null;
};
const over = (top, under) =>
  top
    .slice(0, 3)
    .map((c, i) => c * top[3] + under[i] * (1 - top[3]))
    .concat(1);
const lum = (c) =>
  c
    .slice(0, 3)
    .map((v) => (v / 255 <= 0.04045 ? v / 255 / 12.92 : ((v / 255 + 0.055) / 1.055) ** 2.4))
    .reduce((s, v, i) => s + v * [0.2126, 0.7152, 0.0722][i], 0);
const contrast = (a, b) => {
  const [hi, lo] = [lum(a), lum(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
};
const TEXT = ['--text', '--muted', '--faint', '--accent-text'];
function surfaces(t) {
  const out = {};
  for (const base of ['--bg', '--sidebar', '--surface', '--raised', '--scene']) {
    out[base] = rgba(t[base]);
    for (const tint of ['--overlay', '--selected', '--hover', '--active', '--accent-soft'])
      out[`${tint} on ${base}`] = over(rgba(t[tint]), out[base]);
  }
  return out;
}

test('the two light theme blocks define the same tokens', () => {
  const media = raw.match(/:root:not\(\[data-theme="dark"\]\) \{[^}]*\}/)[0];
  assert.deepEqual(tokens(media), light);
});

for (const [name, t] of Object.entries({ dark, light })) {
  test(`${name} theme: text tokens reach 4.5:1 on every surface`, () => {
    const low = [];
    for (const [where, bg] of Object.entries(surfaces(t)))
      for (const tok of TEXT) {
        const r = contrast(rgba(t[tok]), bg);
        if (r < 4.5) low.push(`${tok} on ${where}: ${r.toFixed(2)}:1`);
      }
    assert.deepEqual(low, []);
  });

  // Status colours are text only on plain panels and inside their own chips, and the farm badges print --bg on them.
  test(`${name} theme: status text reaches 4.5:1`, () => {
    const low = [];
    const check = (what, fg, bg) => contrast(fg, bg) < 4.5 && low.push(`${what}: ${contrast(fg, bg).toFixed(2)}:1`);
    for (const base of ['--bg', '--sidebar', '--surface', '--raised']) {
      const bg = rgba(t[base]);
      for (const tok of ['--ok', '--state', '--danger']) {
        check(`${tok} on ${base}`, rgba(t[tok]), bg);
        check(`${tok} on --overlay on ${base}`, rgba(t[tok]), over(rgba(t['--overlay']), bg));
      }
      for (const [chip, tok] of [
        ['warn', '--state'],
        ['live', '--ok'],
      ]) {
        const pct = raw.match(
          new RegExp(`\\.chip\\.${chip} \\{[^}]*background: color-mix\\(in srgb, var\\(${tok}\\) (\\d+)%`),
        )[1];
        check(`.chip.${chip} on ${base}`, rgba(t[tok]), over([...rgba(t[tok]).slice(0, 3), pct / 100], bg));
      }
    }
    for (const tok of ['--ok', '--state', '--accent', '--missing', '--danger'])
      check(`farm badge digits on ${tok}`, rgba(t['--bg']), rgba(t[tok]));
    assert.deepEqual(low, []);
  });

  test(`${name} theme: faint text stays quieter than muted text`, () => {
    const bg = rgba(t['--surface']);
    assert.ok(contrast(rgba(t['--faint']), bg) < contrast(rgba(t['--muted']), bg));
  });
}

test("the desktop app's pages use the viewer's greys", () => {
  for (const page of ['settings.html', 'server.html']) {
    const html = readFileSync(new URL(`../desktop/${page}`, import.meta.url), 'utf8');
    const [lightRoot, darkRoot] = [...html.matchAll(/:root \{[^}]*\}/g)].map((m) => tokens(m[0]));
    for (const tok of ['--text', '--muted', '--faint']) {
      assert.equal(lightRoot[tok], light[tok], `${page} light ${tok}`);
      assert.equal(darkRoot[tok], dark[tok], `${page} dark ${tok}`);
    }
  }
});
