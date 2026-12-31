// Export as web page (export.js): what an exported file may contain. It goes to people the player picked, and from
// there anywhere, so world coordinates and anything that names a player or server must stay out unless asked for.
// web-dev/export-opens.mjs checks the same page in real browsers.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { buildPage, exportFromViewer } from '../src/client/resources/web/export.js';
import { fileName } from '../src/client/resources/web/export-assets.js';
import { LANGS, MC_LOCALE } from '../src/client/resources/web/translate.js';

const WEB = new URL('../src/client/resources/web/', import.meta.url);
const FX = new URL('../website/fixtures/', import.meta.url);
const fixture = (f) => JSON.parse(readFileSync(new URL(f, FX), 'utf8'));
const PNG = Uint8Array.from([137, 80, 78, 71, 13, 10, 26, 10]);

const ALICE = 'b6d1f0f2-0000-4000-8000-00000000a1ce';
// The shared cottage as the server sends it, moved far out so its coordinates are easy to spot (its surroundings'
// corner at 100023, -64, -200007, the build's at 100031, -63, -199999), with a player's head, a renamed loaf and name tag, and oak stairs in
// its chest, plus fields a future mod might add that name players and servers.
const SHIFT = [100000, 0, -200000];
const cottage = fixture('view-shared.json');
const view = {
  ...cottage,
  origin: cottage.origin.map((v, k) => v + SHIFT[k]),
  contents: Object.fromEntries(
    Object.entries(cottage.contents).map(([key, items]) => [
      key
        .split(',')
        .map((v, k) => +v + SHIFT[k])
        .join(','),
      [
        ...items,
        [5, 1, "Alice_Mines's Head", 'minecraft:item/player_head'],
        [6, 1, 'Kestrel base loot', 'minecraft:item/bread'],
        [7, 3, 'Oak Stairs', 'minecraft:block/oak_planks', 'minecraft:oak_stairs'],
        [8, 1, 'Kestrel_Builds', 'minecraft:item/name_tag', 'minecraft:name_tag'],
      ],
    ]),
  ),
  // An entity with tags a future mod might send, and an icon for an item no entity holds.
  entities: [
    {
      id: 'minecraft:item_frame',
      items: [['minecraft:diamond', 1, 'Kestrel base loot']],
      UUID: ALICE,
      pos: [100043.5, -59.5, -199992.97],
      face: 3,
    },
    { id: 'minecraft:painting', pos: [100044.03, -59.5, -199988.5], face: 5, art: ['minecraft:painting/kebab', 1, 1] },
  ],
  icons: {
    'minecraft:item_frame': 'minecraft:item/item_frame',
    'minecraft:diamond': 'minecraft:item/diamond',
    'minecraft:name_tag': 'Kestrel_Builds',
  },
  recipes: {
    items: {
      'minecraft:item_frame': {
        r: [[1, ['minecraft:stick'], ['minecraft:leather']]],
        u: 0,
        i: 'minecraft:item/item_frame',
      },
      'minecraft:leather': { u: 9, i: 'minecraft:item/leather' },
    },
  },
  // A banner's pattern goes in, counted from the build's corner; a field a future mod might add doesn't.
  layers: { '100040,-60,-199998': [[0, 'minecraft:entity/banner/cross', 11546150, 'Kestrel_Builds']] },
  // Sign text is written by players, so it stays out like a renamed item.
  signs: { '100038,-60,-199998': [[0, -1, [['Kestrel base loot', -1, 0]], [['Alice_Mines', -1, 0]], [], []], null] },
  author: 'Kestrel_Builds',
  owner: ALICE,
  ownerName: 'Alice_Mines',
  contributors: { [ALICE]: { name: 'Alice_Mines', placed: 18 } },
  server: { key: 'server:kestrel.gg', name: 'Kestrel SMP', address: 'kestrel.gg' },
  player: 'Player0',
  dim: 'minecraft:the_nether',
};

/** Everything in the fixtures' state that names a player, a server or a place: none of it may reach a file. */
function secrets() {
  const st = fixture('state.json');
  const out = new Set([
    'Kestrel_Builds',
    'Alice_Mines',
    'Kestrel SMP',
    'kestrel.gg',
    'Kestrel base loot',
    ALICE,
    st.player,
  ]);
  for (const s of [st.server, ...st.servers]) for (const k of ['key', 'name', 'address']) if (s?.[k]) out.add(s[k]);
  for (const s of [...st.shared, ...st.servers.flatMap((s) => s.shared)]) {
    for (const k of ['owner', 'ownerName', 'author']) if (s[k]) out.add(s[k]);
    for (const [uuid, c] of Object.entries(s.contributors || {})) out.add(uuid).add(c.name);
    for (const [uuid, name] of Object.entries(s.players || {})) out.add(uuid).add(name);
  }
  out.delete('');
  return [...out];
}

async function exportOf(opts = {}) {
  const page = await buildPage({
    read: async (f) => readFileSync(new URL(f, WEB), 'utf8'),
    readTex: async () => PNG,
    view,
    name: 'Cottage copy',
    ...opts,
  });
  return unpack(page);
}

async function unpack(page) {
  const m = /<script type="text\/plain" id="litescape-export">([^<]*)<\/script>/.exec(page.html);
  const gz = new Blob([Buffer.from(m[1], 'base64')]).stream().pipeThrough(new DecompressionStream('gzip'));
  return { page, data: await new Response(gz).json() };
}

test('the disclosure counts only inventories with items inside the exported build', async () => {
  for (const contents of [
    undefined,
    {},
    { '100037,-60,-199993': [] },
    { [view.origin]: [[0, 1, '', 'minecraft:item/apple']] },
  ]) {
    const { page, data } = await exportOf({ view: { ...view, contents } });
    assert.equal(page.hasContents, false);
    assert.equal(Object.values(data.view.contents || {}).flat().length, 0);
  }
});

test('an export has no world coordinates, player names or server details by default', async (t) => {
  // Random bytes can look like a coordinate to the check below.
  t.mock.method(crypto, 'getRandomValues', (bytes) => bytes.fill(42));
  const { page, data } = await exportOf();
  assert.equal(data.gatheredId, Buffer.alloc(16, 42).toString('base64'));
  const { files, locales, ...rest } = data;
  const text = JSON.stringify(rest);
  // Outside the packed data the page is index.html and style.css, so a word they already have ("test") isn't a leak.
  const shell = page.html.replace(/id="litescape-export">[^<]*/, '');
  const source = readFileSync(new URL('index.html', WEB), 'utf8') + readFileSync(new URL('style.css', WEB), 'utf8');
  for (const s of secrets()) {
    assert.ok(!text.includes(s), `the export's data has ${s}`);
    assert.ok(!shell.includes(s) || source.includes(s), `the page has ${s}`);
  }
  // Positions count from 0, 0, 0 at the build's corner; no X or Z of the world is left anywhere.
  assert.deepEqual(data.view.origin, [0, 0, 0]);
  assert.equal(page.hasContents, true);
  assert.deepEqual(Object.keys(data.view.contents).sort(), ['6,3,6', '7,3,12']);
  assert.ok(
    !/100\d\d\d|199\d\d\d|200\d\d\d/.test(text),
    `the export has a world X or Z: ${text.match(/.{40}(100|199|200)\d\d\d.{20}/)}`,
  );
  // Items are named after their kind, since a name can be one a player typed or a player's own.
  // The fixtures' items and those two have no id, so they keep a name made from their icon.
  assert.deepEqual(
    data.view.contents['7,3,12'].map((i) => i[4] ?? i[2]),
    ['Redstone', 'Stick', 'Player Head', 'Bread', 'minecraft:oak_stairs', 'minecraft:name_tag'],
  );
  // Entity positions count from the build's corner too.
  assert.deepEqual(data.view.entities, [
    { id: 'minecraft:item_frame', items: [['minecraft:diamond', 1]], pos: [12.5, 3.5, 6.03], face: 3 },
    { id: 'minecraft:painting', pos: [13.03, 3.5, 10.5], face: 5, art: ['minecraft:painting/kebab', 1, 1] },
  ]);
  assert.deepEqual(Object.keys(data.view.icons), ['minecraft:item_frame', 'minecraft:diamond']);
  assert.deepEqual(data.view.recipes, view.recipes); // raw materials (raw.js) work offline, icons included
  assert.deepEqual(data.view.layers, { '9,3,1': [[0, 'minecraft:entity/banner/cross', 11546150]] });
  // Only fields someone decided are safe to send.
  assert.deepEqual(Object.keys(data.view).sort(), [
    'biomes',
    'blocks',
    'contents',
    'entities',
    'icons',
    'id',
    'layers',
    'name',
    'origin',
    'palette',
    'recipes',
    'size',
    'source',
    'spawnRule',
    'tex',
    'type',
  ]);
  assert.deepEqual(Object.keys(data.state).sort(), ['app', 'files', 'inWorld', 'servers', 'version']);
  assert.equal(data.notes, '');
  assert.deepEqual(data.pins, []);
  assert.equal(data.coords, false);
});

test('captured surroundings stay out: the export is the build alone', async () => {
  const { data } = await exportOf();
  assert.deepEqual(data.view.size, [20, 14, 19]);
  assert.equal(data.view.terrainFrom, undefined);
  assert.equal(data.view.palette.length, view.terrainFrom);
  const blocks = new Uint16Array(Uint8Array.from(Buffer.from(data.view.blocks, 'base64')).buffer);
  assert.equal(blocks.length, 20 * 14 * 19);
  assert.ok(blocks.every((b) => b < view.terrainFrom));
  // Only the textures the build draws, not the land's: not even their names.
  const texOf = (e) => [...(e?.q || []).map((q) => q[0]), ...(e?.f ? [e.f.t] : [])];
  const used = new Set(data.view.palette.flatMap(texOf));
  assert.deepEqual(
    [...used].sort((a, b) => a - b),
    [...data.view.tex.keys()],
  );
  const items = Object.values(data.view.contents).flatMap((list) => list.map((i) => i[3]));
  // leather: a recipe's; the cross: a banner's pattern
  const icons = [
    'minecraft:item/item_frame',
    'minecraft:item/diamond',
    'minecraft:item/leather',
    'minecraft:entity/banner/cross',
  ];
  const want = [...data.view.tex.map((t) => t.id), ...items, ...icons];
  assert.deepEqual(Object.keys(data.tex).sort(), [...new Set(want)].sort());
  const build = new Set(
    view.palette
      .slice(0, view.terrainFrom)
      .flatMap(texOf)
      .map((i) => view.tex[i].id),
  );
  const land = view.palette
    .slice(view.terrainFrom)
    .flatMap(texOf)
    .map((i) => view.tex[i].id);
  const landOnly = land.filter((id) => !build.has(id));
  assert.ok(landOnly.length, 'the fixture has land-only textures');
  for (const id of landOnly) assert.ok(!JSON.stringify(data).includes(id), `the export names ${id}`);
});

test("item frames keep their model, its textures and their item's rotation", async () => {
  const { frames } = fixture('view-sorter.json');
  const [frame, painting] = view.entities;
  const { data } = await exportOf({ view: { ...view, frames, entities: [{ ...frame, rot: 2 }, painting] } });
  assert.deepEqual(data.view.frames, frames);
  assert.equal(data.view.entities[0].rot, 2);
  for (const sprite of ['minecraft:block/item_frame', 'minecraft:block/birch_planks'])
    assert.ok(data.tex[sprite], sprite);
  const unframed = await exportOf({ view: { ...view, frames, entities: [painting] } });
  assert.equal(unframed.data.view.frames, undefined, 'a build without item frames carries no frame models');
});

test("recorded looks of frames' items and entities go in as geometry and textures, nothing else", async () => {
  const quad = ['minecraft:item/diamond', 0, -1, 1, 3, ...Array.from({ length: 20 }, (_, i) => i / 20)];
  const looks = {
    a1: [quad, ['Kestrel base loot', 0, -1, 1, 3, ...quad.slice(5)], [...quad, 'Alice_Mines']],
    b2: [['minecraft:item/emerald', 0, -1, 1, 3, ...quad.slice(5)]], // no entity holds it
  };
  const [frame, painting] = view.entities;
  const { data } = await exportOf({
    view: {
      ...view,
      looks,
      entities: [
        { ...frame, held: 'a1' },
        { ...painting, look: 'a1' },
        { ...painting, look: 'zz' },
      ],
    },
  });
  assert.equal(data.view.entities[0].held, 'a1');
  assert.deepEqual(
    data.view.entities.map((e) => e.look),
    [undefined, 'a1', undefined],
  );
  assert.deepEqual(data.view.looks, { a1: [quad] });
  assert.ok(data.tex['minecraft:item/diamond']);
  assert.ok(!data.tex['minecraft:item/emerald']);
});

test("a campfire's and a shelf's items go in as a slot and a look, counted from the build's corner", async () => {
  const quad = ['minecraft:item/beef', 0, -1, 1, 3, ...Array.from({ length: 20 }, (_, i) => i / 20)];
  const { data } = await exportOf({
    view: {
      ...view,
      entities: [], // their looks go in without any entity holding one
      looks: { a1: [quad], b2: [['minecraft:item/emerald', 0, -1, 1, 3, ...quad.slice(5)]] },
      placed: {
        '100040,-60,-199998': [
          [0, 'a1', 1, 'Alice_Mines'],
          [1, 'zz'],
          ['Kestrel', 'a1'],
        ],
        '100000,-60,-199998': [[0, 'b2']], // outside the build
      },
    },
  });
  assert.deepEqual(data.view.placed, { '9,3,1': [[0, 'a1', 1]] });
  assert.deepEqual(data.view.looks, { a1: [quad] });
  assert.ok(data.tex['minecraft:item/beef']);
  assert.ok(!data.tex['minecraft:item/emerald']);
});

test('world coordinates and notes go in only when the player turns them on', async () => {
  const { data } = await exportOf({ coords: true, notes: 'Hopper line first.' });
  assert.deepEqual(data.view.origin, [100031, -63, -199999]);
  assert.deepEqual(Object.keys(data.view.contents).sort(), ['100037,-60,-199993', '100038,-60,-199987']);
  assert.equal(data.notes, 'Hopper line first.');
  assert.equal(data.coords, true);
});

test('export never silently drops a pending 51st note', async () => {
  const pins = Array.from({ length: 51 }, (_, index) => ({ at: [0, 0, 0], text: String(index) }));
  await assert.rejects(exportOf({ pins }), /at most 50 notes/);
  assert.equal((await exportOf({ pins: pins.slice(0, 50) })).data.pins.length, 50);
  assert.deepEqual((await exportOf({ pins: [] })).data.pins, []);
});

test('pinned notes go in as a block of the build and plain text, nothing else', async () => {
  const pins = [
    { at: [3, 2, 5], text: "Clock here, <b>don't break</b>", by: 'Alice', localId: 'deadbeef'.repeat(4) },
    { at: [20, 0, 0], text: 'outside the build' },
    { at: [1, 1, 1], text: '   ' },
    { at: [0, 0, 0], text: 'x'.repeat(300) },
    { at: [2, 2, 2], text: ' two\u2028lines\n ' },
  ];
  const { page, data } = await exportOf({ coords: true, pins });
  assert.deepEqual(data.pins, [
    { at: [3, 2, 5], text: "Clock here, <b>don't break</b>" }, // from the corner even with world coordinates
    { at: [0, 0, 0], text: 'x'.repeat(200) },
    { at: [2, 2, 2], text: 'two lines' },
  ]);
  assert.ok(!page.html.includes('<b>don')); // packed, and the viewer escapes it where it shows it
});

test('the export disclosure compares game names saved for this build across languages', async () => {
  const labels = { 'minecraft:oak_planks': 'Boards', 'minecraft:leather': 'Hide' };
  const unrelated = { 'minecraft:beacon': 'Beacon' };
  for (const japanese of [null, unrelated, { 'minecraft:oak_planks': 'Boards' }]) {
    const { page } = await exportOf({ readNames: async (code) => (code === 'ja_jp' ? japanese : labels) });
    assert.deepEqual(page.missingNameLanguages, ['ja']);
    assert.equal(page.named, false);
  }
  const full = await exportOf({ readNames: async () => labels });
  assert.equal(full.page.named, true);
  assert.deepEqual(full.page.missingNameLanguages, []);
  const empty = await exportOf({ readNames: async () => unrelated });
  assert.equal(empty.page.named, false);
  assert.deepEqual(empty.page.missingNameLanguages, []);
});

test('the file names what it holds in every language, and nothing else', async () => {
  const readNames = async (code) =>
    code === 'de_de'
      ? { 'minecraft:oak_planks': 'Eichenholzbretter', 'minecraft:leather': 'Leder', 'minecraft:beacon': 'Leuchtfeuer' }
      : code === 'zh_cn'
        ? { 'minecraft:oak_planks': '橡木木板', 'minecraft:zombie': '僵尸' }
        : null; // a block table without names
  const { data } = await exportOf({ readNames });
  assert.deepEqual(data.names.de, { 'minecraft:oak_planks': 'Eichenholzbretter', 'minecraft:leather': 'Leder' });
  assert.deepEqual(data.names['zh-CN'], { 'minecraft:oak_planks': '橡木木板', 'minecraft:zombie': '僵尸' });
  assert.deepEqual(Object.keys(data.names), Object.keys(MC_LOCALE));
  assert.deepEqual(data.names.fr, {});
});

test("the view's swaps go in as pairs of block ids, nothing else", async () => {
  const swaps = [
    ['minecraft:oak_planks', 'minecraft:spruce_planks'],
    ['minecraft:chest', 'minecraft:barrel', 'extra'],
    ['<b>', 'minecraft:stone'],
    'minecraft:dirt',
  ];
  const { data } = await exportOf({ swaps });
  assert.deepEqual(data.swaps, [['minecraft:oak_planks', 'minecraft:spruce_planks']]);
  assert.deepEqual((await exportOf()).data.swaps, []);
});

test("a build's name can't add markup to the page", async () => {
  const name = '</title><script>alert(1)</script><img src=x onerror=alert(2)>';
  const { page, data } = await exportOf({ name, notes: name });
  assert.equal(page.html.match(/<script\b/g).length, 2); // the packed data and the script that unpacks it
  assert.ok(!page.html.includes('<img src=x'));
  assert.ok(page.html.includes('<title>&lt;/title&gt;&lt;script&gt;alert(1)&lt;/script&gt;'));
  assert.equal(data.view.name, name); // the viewer escapes it where it shows it
  assert.equal(page.file, 'title script alert(1) script img src=x onerror=alert(2).html');
});

test("the desktop app's copy of the page exports too, without the app's language", async () => {
  const read = async (f) => readFileSync(new URL(f, WEB), 'utf8').replace('<html', '<html data-lang="de"'); // farmwindow.js
  const { page } = await exportOf({ read });
  assert.ok(page.html.includes('<html lang="en" class="exported">'));
  assert.ok(!page.html.includes('data-lang'));
});

test('the file name works on every system', () => {
  assert.equal(fileName('Iron Farm v2'), 'Iron Farm v2.html');
  assert.equal(fileName('a/b\\c:d*e?f"g|h'), 'a b c d e f g h.html');
  assert.equal(fileName('...'), 'Litescape build.html');
  assert.equal(fileName(''), 'Litescape build.html');
  assert.equal(fileName(undefined, '.png'), 'Litescape build.png');
  assert.equal(fileName('樱花小屋', '-turntable.webm'), '樱花小屋-turntable.webm');
  assert.equal(fileName('x'.repeat(200)), `${'x'.repeat(80)}.html`);
});

test('inline styles omit standalone comments and indentation but keep strings and adjacent rules', async () => {
  const directive = '/* biome-ignore lint/style/noDescendingSpecificity: keep order */';
  const css = `.note::before {\n  content: "a\\\n  b";\n  color: red;\n}\n  ${directive}\n  /* description */\n.note { content: "${directive}"; }`;
  const read = async (f) => (f === 'style.css' ? css : readFileSync(new URL(f, WEB), 'utf8'));
  const { page } = await exportOf({ read });
  assert.ok(
    page.html.includes(`.note::before {\ncontent: "a\\\n  b";\ncolor: red;\n}\n.note { content: "${directive}"; }`),
  );
});

test('the page carries every file the viewer loads, and a typical build stays small', async () => {
  const { page, data } = await exportOf();
  assert.ok(!data.files['studio.js'] && !data.files['studio-locales.js']);
  for (const lang of Object.keys(LANGS)) {
    if (lang === 'en') continue;
    const path = `locales/${lang}.js`;
    const source = data.locales.map((row) => row[path]).join('');
    assert.equal(source, readFileSync(new URL(path, WEB), 'utf8'), path);
    assert.ok(!source.includes('Opposite corner'));
  }
  for (const f of ['app.js', 'mesher.js', 'order.js', 'i18n.js', 'vendor/three.module.min.js'])
    assert.ok(data.files[f], `${f} is missing`);
  assert.ok(
    !data.files['comparison.js'] && !data.files['comparison-locales.js'] && !page.html.includes('.comparison-filters'),
  );
  assert.ok(!page.html.includes('src="app.js"') && !page.html.includes('href="style.css"'));
  assert.ok(!page.html.includes('logo.svg"'), 'the logo is a file next to the page');
  assert.ok(!data.files['export.js']);
  assert.ok(data.files['export-assets.js']);
  assert.ok(page.bytes < 1e6, `the cottage's page is ${page.bytes} bytes`);
});

test('local lookup records never cross the palette or names boundary', async () => {
  const id = 'minecraft:oak_planks';
  const privateLabels = {
    names: { [id]: 'local-only official' },
    english: { [id]: 'local-only English' },
    aliases: [{ [id]: 'local-only override' }],
  };
  const palette = view.palette.map(
    (e) =>
      e && {
        ...e,
        name: 'local-only label',
        search: privateLabels,
        ...(e.f && { f: { ...e.f, label: 'local-only fluid' } }),
      },
  );
  const { data, page } = await exportOf({
    view: { ...view, palette, ...privateLabels },
    readNames: async (code) => (code === 'de_de' ? { [id]: 'exportable control' } : privateLabels),
  });
  assert.equal(data.names.de[id], 'exportable control');
  assert.ok(!JSON.stringify(data).includes('local-only'));
  assert.ok(!page.html.includes('local-only'));
  assert.deepEqual(data.view.palette, (await exportOf()).data.view.palette);
});

test('a new web export fetches only the assets that failed on the previous save', async (t) => {
  const texture = 'minecraft:block/oak_planks';
  const png = 'tex/minecraft/block/oak_planks';
  const names = 'api/names?lang=ja_jp';
  const label = { 'minecraft:oak_stairs': 'テスト用の階段' };
  const requests = [];
  let missing = true;
  globalThis.location = new URL('https://viewer.invalid/');
  t.after(() => {
    delete globalThis.location;
  });
  t.mock.method(globalThis, 'fetch', async (url) => {
    requests.push(url);
    if (missing && url === png) return new Response(null, { status: 404 });
    if (missing && url === names) return new Response(null, { status: 500 });
    if (url.startsWith('tex/')) return new Response(PNG);
    if (url.startsWith('api/names?')) return Response.json(url === names ? label : {});
    return new Response(readFileSync(new URL(url, WEB)));
  });

  const save = async () => (await unpack(await exportFromViewer(view, { name: 'Cottage' }))).data;
  const first = await save();
  assert.equal(first.tex[texture], undefined);
  assert.deepEqual(first.names.ja, {});
  assert.equal(requests.filter((url) => url === png || url === names).length, 2);

  requests.length = 0;
  missing = false;
  const second = await save();
  assert.deepEqual(requests.sort(), [names, png]);
  assert.equal(second.tex[texture], Buffer.from(PNG).toString('base64'));
  assert.deepEqual(second.names.ja, label);

  requests.length = 0;
  const third = await save();
  assert.deepEqual(requests, []);
  assert.equal(third.tex[texture], Buffer.from(PNG).toString('base64'));
  assert.deepEqual(third.names.ja, label);
});

test('Desktop exports only the current saved labels after changing or removing a pack', async (t) => {
  const id = 'minecraft:oak_planks';
  const model = {
    size: [1, 1, 1],
    origin: [0, 0, 0],
    blocks: new Uint16Array([0]),
    tex: [],
    palette: [{ n: id, p: '', q: [], name: 'private lookup' }],
  };
  let label;
  globalThis.location = new URL('litescape-app://viewer/');
  t.after(() => {
    delete globalThis.location;
  });
  t.mock.method(globalThis, 'fetch', async (url) => {
    if (!url.startsWith('api/names?')) return new Response(readFileSync(new URL(url, WEB)));
    if (url.includes('search')) return Response.json({ [id]: 'private lookup' });
    return label ? Response.json({ [id]: label }) : new Response(null, { status: 404 });
  });
  for (label of ['Saved pack A', 'Saved pack B', undefined]) {
    const { data } = await unpack(await exportFromViewer(model, { name: 'Test' }));
    for (const names of Object.values(data.names)) assert.deepEqual(names, label ? { [id]: label } : {});
    assert.ok(!JSON.stringify(data).includes('private lookup'));
  }
});
