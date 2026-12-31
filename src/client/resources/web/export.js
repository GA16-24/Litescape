// Export as web page: one .html file that runs these same viewer files with no Minecraft, server or network.
// ES modules and fetch don't load from file://, so everything goes in the file: index.html with style.css inline,
// then the modules, the view and its textures, gzipped into one base64 block that boot() unpacks into blob: URLs.
// No side effects, so the Node tests can build a page from the repo's files.
import { textureUrl } from './assets.js';
import { fileName, texturesOf } from './export-assets.js';
import { MAX_PINS } from './local-lists.js';
import { pretty } from './names.js';
import { toDense } from './sections.js';
import { LANGS, MC_LOCALE } from './translate.js';

// Relative imports (from or import, then a quoted ./ or ../ path). The page rewrites them to the modules' blob: URLs.
const IMPORTS = /\b(?:from|import)\s*'(\.\.?\/[^']+)'/g;
// Workers app.js starts, by file name.
const WORKERS = /\bnewWorker\('([^']+)'/g;

const resolve = (from, rel) => new URL(rel, `http://x/${from}`).pathname.slice(1);

/** Every file the page loads: app.js and what it imports, its workers and each language. */
async function sources(read) {
  const files = {};
  const queue = ['app.js', ...Object.keys(LANGS).flatMap((l) => (l === 'en' ? [] : [`locales/${l}.js`]))];
  while (queue.length) {
    const f = queue.shift();
    if (Object.hasOwn(files, f)) continue;
    files[f] = await read(f);
    for (const [, rel] of files[f].matchAll(IMPORTS)) queue.push(resolve(f, rel));
    for (const [, w] of files[f].matchAll(WORKERS)) queue.push(w);
  }
  // The same English keys recur in each language, farther apart than gzip's 32 KiB window.
  // Group a few lines from each file at a time so matching keys sit close together, without parsing the JS.
  const batch = 32;
  const locales = [];
  for (const path of Object.keys(files)) {
    if (!path.startsWith('locales/')) continue;
    const lines = files[path].split(/(?<=\n)/);
    for (let i = 0; i < lines.length; i += batch) {
      locales[i / batch] ??= {};
      locales[i / batch][path] = lines.slice(i, i + batch).join('');
    }
    delete files[path];
  }
  return { files, locales };
}

const b64decode = (s) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));
function b64encode(bytes) {
  let s = '';
  for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(s);
}

/** The parts of a view (an api/view answer) that go in an export. An allow-list, so a field the mod adds later stays
 * out until someone decides it's safe to send. Captured surroundings are cropped off: the shape of the land can
 * locate a base as well as coordinates can. Without `coords`, positions count from 0, 0, 0 at the build's corner. */
export function exportView(view, { name = '', coords = false } = {}) {
  let { size, blocks, palette, origin } = view;
  if (blocks?.at instanceof Int32Array) blocks = toDense(blocks); // the page keeps them in sections; the exported one reads them all
  if (ArrayBuffer.isView(blocks))
    blocks = b64encode(new Uint8Array(blocks.buffer, blocks.byteOffset, blocks.byteLength));
  if (view.inner) {
    const [dx, dy, dz, ix, iy, iz] = view.inner;
    const [sx, , sz] = size;
    const from = new Uint16Array(b64decode(blocks).buffer);
    const out = new Uint16Array(ix * iy * iz);
    for (let y = 0, i = 0; y < iy; y++)
      for (let z = 0; z < iz; z++, i += ix)
        out.set(from.subarray(((y + dy) * sz + z + dz) * sx + dx, ((y + dy) * sz + z + dz) * sx + dx + ix), i);
    // Surroundings also fill the build's own air; their palette entries come after the build's.
    for (let i = 0; i < out.length; i++) if (out[i] >= view.terrainFrom) out[i] = 0;
    size = [ix, iy, iz];
    blocks = b64encode(new Uint8Array(out.buffer));
    palette = palette.slice(0, view.terrainFrom);
    origin = origin.map((v, k) => v + view.inner[k]);
  }
  // Only the textures the kept blocks draw: the land's would name what's around the build (ores, sculk, bedrock).
  const used = new Map();
  const texOf = (i) => {
    if (!used.has(i)) used.set(i, used.size);
    return used.get(i);
  };
  // Keep model and state fields only. In particular, display labels and search data belong to this device.
  const fields = [
    'n',
    'p',
    'i',
    'stack',
    'air',
    'be',
    'opaque',
    'selfCull',
    'light',
    'spawnOn',
    'spawnIn',
    'open',
    'collides',
    'parts',
    'sign',
    'fallback',
  ];
  palette = palette.map((e) => {
    if (!e) return e;
    const entry = Object.fromEntries(fields.filter((key) => Object.hasOwn(e, key)).map((key) => [key, e[key]]));
    if (e.q) entry.q = e.q.map(([t, ...rest]) => [texOf(t), ...rest]);
    if (e.f) {
      const { k, t, c, l, h } = e.f;
      entry.f = { k, t: texOf(t), c, l, h };
    }
    return entry;
  });
  const tex = [...used.keys()].map((i) => view.tex[i]);
  const at = coords ? origin : [0, 0, 0];
  const contents = {};
  for (const [key, items] of Object.entries(view.contents || {})) {
    const p = key.split(',').map((v, k) => v - origin[k]);
    // An item's name can be one a player typed, or a player's ("Alice's Head"), so it's named after its item id. Views
    // from before the mod sent ids fall back to the icon's name, which for block items is a texture's ("Oak Planks").
    if (p.every((v, k) => v >= 0 && v < size[k]))
      contents[p.map((v, k) => v + at[k]).join(',')] = items.map(([slot, n, , sprite, id]) => [
        slot,
        n,
        id ? '' : sprite ? pretty(sprite.slice(sprite.lastIndexOf('/') + 1)) : '',
        sprite,
        ...(id ? [id] : []),
      ]);
  }
  const out = {
    type: 'file',
    id: 'export',
    name: String(name),
    source: 'file',
    origin: at,
    size,
    blocks,
    palette,
    tex,
  };
  if (Object.keys(contents).length) out.contents = contents;
  // Banner patterns: which pattern in which dye, nothing a player typed.
  const layers = {};
  for (const [key, list] of Object.entries(view.layers || {})) {
    const p = key.split(',').map((v, k) => v - origin[k]);
    const kept = (Array.isArray(list) ? list : [])
      .filter(([part, id, tint]) => Number.isInteger(part) && typeof id === 'string' && Number.isInteger(tint))
      .map(([part, id, tint]) => [part, id, tint]);
    if (kept.length && p.every((v, k) => v >= 0 && v < size[k])) layers[p.map((v, k) => v + at[k]).join(',')] = kept;
  }
  if (Object.keys(layers).length) out.layers = layers;
  // Entities keep their ids, held item ids, where they are and which way they face; icons only those ids' sprites,
  // looks only the geometry of those entities and what they hold.
  const num = (v) => typeof v === 'number' && Number.isFinite(v);
  const looks = {};
  for (const [key, quads] of Object.entries(view.looks || {})) {
    const kept = (Array.isArray(quads) ? quads : []).filter(
      (q) =>
        Array.isArray(q) &&
        q.length === 25 &&
        /^[a-z0-9_.-]+:[a-z0-9_./-]+$/.test(q[0]) &&
        q.slice(1, 5).every(Number.isInteger) &&
        q.slice(5).every(num),
    );
    if (kept.length) looks[key] = kept.map((q) => [...q]);
  }
  const entities = (view.entities || [])
    .filter((e) => typeof e.id === 'string')
    .map(({ id, items, pos, face, rot, yaw, art, held, look }) => ({
      id,
      ...(items && {
        items: items.filter(([i, n]) => typeof i === 'string' && Number.isInteger(n)).map(([i, n]) => [i, n]),
      }),
      ...(pos?.length === 3 &&
        pos.every(num) && { pos: pos.map((v, k) => Math.round((v - origin[k] + at[k]) * 1000) / 1000) }),
      ...(Number.isInteger(face) && { face }),
      ...(Number.isInteger(rot) && { rot }),
      ...(num(yaw) && { yaw }),
      ...(typeof art?.[0] === 'string' && num(art[1]) && num(art[2]) && { art: [art[0], art[1], art[2]] }),
      ...(typeof held === 'string' && Object.hasOwn(looks, held) && { held }),
      ...(typeof look === 'string' && Object.hasOwn(looks, look) && { look }),
    }));
  // What campfires and shelves show: a slot and its item's look, nothing a player typed.
  const placed = {};
  for (const [key, list] of Object.entries(view.placed || {})) {
    const p = key.split(',').map((v, k) => v - origin[k]);
    const kept = (Array.isArray(list) ? list : [])
      .filter(([slot, look]) => Number.isInteger(slot) && typeof look === 'string' && Object.hasOwn(looks, look))
      .map(([slot, look, bottom]) => (bottom === 1 ? [slot, look, 1] : [slot, look]));
    if (kept.length && p.every((v, k) => v >= 0 && v < size[k])) placed[p.map((v, k) => v + at[k]).join(',')] = kept;
  }
  if (Object.keys(placed).length) out.placed = placed;
  const held = Object.fromEntries(
    [
      ...entities.flatMap((e) => [e.held, e.look]),
      ...Object.values(placed).flatMap((list) => list.map(([, look]) => look)),
    ]
      .filter(Boolean)
      .map((key) => [key, looks[key]]),
  );
  const icons = {};
  for (const id of entities.flatMap((e) => [e.id, ...(e.items || []).map(([i]) => i)]))
    if (typeof view.icons?.[id] === 'string') icons[id] = view.icons[id];
  const framed = view.frames && entities.some((e) => e.id.endsWith('item_frame'));
  if (entities.length)
    Object.assign(out, {
      entities,
      icons,
      ...(framed && { frames: view.frames }),
    });
  if (Object.keys(held).length) out.looks = held;
  for (const k of ['spawnRule', 'biomes', 'unknown', 'recipes']) if (view[k] != null) out[k] = view[k];
  return out;
}

const escHtml = (s) =>
  String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);

function swap(html, from, to) {
  if (!html.includes(from)) throw new Error(`index.html no longer has ${from}; update export.js`);
  return html.replace(from, () => to);
}

async function gzip(text) {
  const stream = new Blob([text]).stream().pipeThrough(new CompressionStream('gzip'));
  return new Uint8Array(await new Response(stream).arrayBuffer());
}

/**
 * Runs in the exported page: unpacks the files and starts app.js. Kept to what every current browser does from
 * file://: blob: module scripts, and classic workers (Chrome won't start a module worker from a blob: URL there).
 */
function boot(imports) {
  const IMPORTS = new RegExp(imports, 'g');
  const packed = Uint8Array.from(atob(document.getElementById('litescape-export').textContent), (c) => c.charCodeAt(0));
  const stream = new Blob([packed]).stream().pipeThrough(new DecompressionStream('gzip'));
  new Response(stream)
    .json()
    .then((x) => {
      for (const path of Object.keys(x.locales[0] ?? {})) x.files[path] = x.locales.map((row) => row[path]).join('');
      delete x.locales;
      const blob = (code) => URL.createObjectURL(new Blob([code], { type: 'text/javascript' }));
      const urls = {};
      const url = (f) => {
        urls[f] ??= blob(
          x.files[f].replace(IMPORTS, (m, rel) => m.replace(rel, url(new URL(rel, `http://x/${f}`).pathname.slice(1)))),
        );
        return urls[f];
      };
      for (const id in x.tex) x.tex[id] = `data:image/png;base64,${x.tex[id]}`;
      globalThis.litescapeExport = {
        ...x,
        url,
        worker: (f) => new Worker(blob(x.files[f].replace(/^export /gm, ''))),
      };
      return import(url('app.js'));
    })
    .catch((e) => console.error('Litescape export', e));
}

/** Notes pinned to blocks, for the file: a block of the build, from its corner, and plain text; nothing else. */
export function filePins(pins, size) {
  if (!Array.isArray(pins)) return [];
  if (pins.length > MAX_PINS) throw new Error('A build can have at most 50 notes');
  return pins
    .filter(
      (p) =>
        Array.isArray(p?.at) &&
        p.at.length === 3 &&
        p.at.every((v, k) => Number.isInteger(v) && v >= 0 && v < size[k]) &&
        typeof p.text === 'string' &&
        p.text.trim(),
    )
    .map((p) => ({
      at: [...p.at],
      text: p.text
        .replace(/[\p{Cc}\u2028\u2029]+/gu, ' ')
        .trim()
        .slice(0, 200),
    }));
}

/** The view's material swaps, for the file: pairs of block ids, nothing else. */
export const fileSwaps = (swaps) =>
  (Array.isArray(swaps) ? swaps : [])
    .filter(
      (p) =>
        Array.isArray(p) &&
        p.length === 2 &&
        p.every((id) => typeof id === 'string' && /^[a-z0-9_.-]+:[a-z0-9_./-]+$/.test(id)),
    )
    .slice(0, 64)
    .map(([from, to]) => [from, to]);

/** The names of every id the file mentions, in each of the viewer's languages: the reader may not speak the player's. */
async function fileNames(parts, readNames) {
  const ids = new Set([...JSON.stringify(parts).matchAll(/"([a-z0-9_.-]+:[a-z0-9_./-]+)"/g)].map((m) => m[1]));
  const all = await Promise.all(
    Object.entries(MC_LOCALE).map(async ([l, code]) => {
      const names = (await readNames(code)) ?? {};
      return [
        l,
        Object.fromEntries([...ids].flatMap((id) => (typeof names[id] === 'string' ? [[id, names[id]]] : []))),
      ];
    }),
  );
  return Object.fromEntries(all);
}

function nameCoverage(names) {
  const ids = new Set();
  const counts = {};
  for (const [lang, labels] of Object.entries(names)) {
    counts[lang] = 0;
    for (const [id, label] of Object.entries(labels)) {
      if (!label.trim()) continue;
      ids.add(id);
      counts[lang]++;
    }
  }
  const missingNameLanguages = Object.keys(counts).filter((lang) => counts[lang] < ids.size);
  return { named: ids.size > 0 && !missingNameLanguages.length, missingNameLanguages };
}

/**
 * Builds the page. read(path) gives a viewer file's text; readTex(id) gives a texture's PNG bytes, or null when it
 * has none; readNames(code) the game's names in a language, { id: name }, or null.
 */
export async function buildPage({
  read,
  readTex,
  readNames = async () => null,
  view,
  name,
  notes = '',
  pins = [],
  swaps = [],
  coords = false,
  version = '',
  look,
}) {
  const v = exportView(view, { name, coords });
  const pinned = filePins(pins, v.size);
  const [{ files, locales }, html, css, logo] = await Promise.all([
    sources(read),
    read('index.html'),
    read('style.css'),
    read('logo.svg'),
  ]);
  const ids = texturesOf(v);
  const tex = {};
  await Promise.all(
    ids.map(async (id) => {
      const png = await readTex(id);
      if (png) tex[id] = b64encode(png);
    }),
  );
  const kept = fileSwaps(swaps);
  const payload = {
    files,
    locales,
    gatheredId: b64encode(crypto.getRandomValues(new Uint8Array(16))),
    view: v,
    // the zombie is the spawn panel's mob in a view without a spawn rule
    names: await fileNames([{ ...v, name: '', blocks: '', tex: [] }, kept, 'minecraft:zombie'], readNames),
    state: { app: true, inWorld: false, servers: [], version, look, files: [{ id: 'export', name: v.name }] },
    tex,
    notes: String(notes || ''),
    pins: pinned,
    swaps: kept,
    coords,
  };
  const packed = b64encode(await gzip(JSON.stringify(payload)));
  if (/<\/style/i.test(css)) throw new Error('style.css has </style in it');
  // The desktop app adds its own language (farmwindow.js); whoever opens the file reads it in theirs.
  let page = swap(
    html.replace(/<html data-lang="[^"]*"/, '<html'),
    '<html lang="en">',
    '<html lang="en" class="exported">',
  );
  page = swap(
    page,
    '<title>Litescape</title>',
    `<title>${escHtml(name ? `${name} · Litescape` : 'Litescape')}</title>`,
  );
  // The inline stylesheet is uncompressed. Drop indentation and standalone comments, keeping escaped lines.
  const inline = css.replace(/(?<!\\)\n +/g, '\n').replace(/(?<!\\)\n\/\* [^*\n]+\*\/(?=\n)/g, '');
  page = swap(page, '<link rel="stylesheet" href="style.css">', `<style>\n${inline}</style>`);
  const logoUri = `data:image/svg+xml;base64,${b64encode(new TextEncoder().encode(logo))}`;
  page = swap(page, 'href="logo.svg"', `href="${logoUri}"`);
  page = swap(page, 'src="logo.svg"', `src="${logoUri}"`);
  page = swap(
    page,
    '<script type="module" src="app.js"></script>',
    `<script type="text/plain" id="litescape-export">${packed}</script>\n  <script>(${boot})(${JSON.stringify(IMPORTS.source)});</script>`,
  );
  return {
    html: page,
    bytes: new TextEncoder().encode(page).length,
    file: fileName(name),
    textures: Object.keys(tex).length,
    hasContents: Object.values(v.contents || {}).some((items) => items.length),
    ...nameCoverage(payload.names),
  };
}

/** buildPage() for the viewer, which reads its files, textures and names from the page's own server. */
const files = new Map();
export function exportFromViewer(view, opts) {
  // Desktop's saved names can change between exports while the viewer stays open.
  const names = location.protocol === 'litescape-app:' ? new Map() : files;
  const get = (url, as, cache = files) => {
    if (!cache.has(url))
      cache.set(
        url,
        fetch(url)
          .then((r) => {
            if (!r.ok) throw new Error(`${url}: ${r.status}`);
            return r[as]();
          })
          .catch((e) => {
            cache.delete(url); // try again next time
            throw e;
          }),
      );
    return cache.get(url);
  };
  return buildPage({
    ...opts,
    view,
    read: (f) => get(f, 'text'),
    readTex: async (id) => {
      const url = textureUrl(id);
      const buf = url && (await get(url, 'arrayBuffer').catch(() => null));
      return buf && new Uint8Array(buf);
    },
    readNames: (code) => get(`api/names?lang=${code}`, 'json', names).catch(() => null),
  });
}
