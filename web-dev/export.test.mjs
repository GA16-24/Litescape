// Export as web page (export.js): what an exported file may contain. It goes to people the player picked, and from
// there anywhere, so world coordinates and anything that names a player or server must stay out unless asked for.
// web-dev/export-opens.mjs checks the same page in real browsers.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { buildPage, fileName } from '../src/client/resources/web/export.js';

const WEB = new URL('../src/client/resources/web/', import.meta.url);
const FX = new URL('../website/fixtures/', import.meta.url);
const fixture = (f) => JSON.parse(readFileSync(new URL(f, FX), 'utf8'));
const PNG = Uint8Array.from([137, 80, 78, 71, 13, 10, 26, 10]);

const ALICE = 'b6d1f0f2-0000-4000-8000-00000000a1ce';
// The shared cottage as the server sends it, plus fields a future mod might add that name players and servers.
const view = {
  ...fixture('view-shared.json'),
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
  const out = new Set(['Kestrel_Builds', 'Alice_Mines', 'Kestrel SMP', 'kestrel.gg', ALICE, st.player]);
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
  const m = /<script type="text\/plain" id="litescape-export">([^<]*)<\/script>/.exec(page.html);
  const gz = new Blob([Buffer.from(m[1], 'base64')]).stream().pipeThrough(new DecompressionStream('gzip'));
  return { page, data: await new Response(gz).json() };
}

test('an export has no world coordinates, player names or server details by default', async () => {
  const { page, data } = await exportOf();
  const { files, ...rest } = data;
  const text = JSON.stringify(rest);
  // Outside the packed data the page is index.html and style.css, so a word they already have ("test") isn't a leak.
  const shell = page.html.replace(/id="litescape-export">[^<]*/, '');
  const source = readFileSync(new URL('index.html', WEB), 'utf8') + readFileSync(new URL('style.css', WEB), 'utf8');
  for (const s of secrets()) {
    assert.ok(!text.includes(s), `the export's data has ${s}`);
    assert.ok(!shell.includes(s) || source.includes(s), `the page has ${s}`);
  }
  // The build's corner is at 31, -63, 1 and its surroundings' at 23, -64, -7. Positions count from 0, 0, 0 instead.
  assert.deepEqual(data.view.origin, [0, 0, 0]);
  assert.deepEqual(Object.keys(data.view.contents).sort(), ['6,3,6', '7,3,12']);
  for (const where of ['31,-63,1', '23,-64,-7', '38,-60,13', '37,-60,7', '[31,-63,1]', '[23,-64,-7]'])
    assert.ok(!text.includes(where), `the export has the world position ${where}`);
  // Only fields someone decided are safe to send.
  assert.deepEqual(Object.keys(data.view).sort(), [
    'biomes',
    'blocks',
    'contents',
    'id',
    'name',
    'origin',
    'palette',
    'size',
    'source',
    'spawnRule',
    'tex',
    'type',
  ]);
  assert.deepEqual(Object.keys(data.state).sort(), ['app', 'files', 'inWorld', 'servers', 'version']);
  assert.equal(data.notes, '');
  assert.equal(data.coords, false);
});

test('captured surroundings stay out: the export is the build alone', async () => {
  const { data } = await exportOf();
  assert.deepEqual(data.view.size, [20, 14, 19]);
  assert.equal(data.view.terrainFrom, undefined);
  assert.equal(data.view.palette.length, view.terrainFrom);
  const blocks = new Uint16Array(Buffer.from(data.view.blocks, 'base64').buffer.slice(0));
  assert.equal(blocks.length, 20 * 14 * 19);
  assert.ok(blocks.every((b) => b < view.terrainFrom));
  // Only the textures the build draws, not the land's.
  const used = new Set(data.view.palette.flatMap((e) => [...(e?.q || []).map((q) => q[0]), ...(e?.f ? [e.f.t] : [])]));
  const items = Object.values(data.view.contents).flatMap((list) => list.map((i) => i[3]));
  assert.deepEqual(
    Object.keys(data.tex).sort(),
    [...new Set([...[...used].map((i) => view.tex[i].id), ...items])].sort(),
  );
});

test('world coordinates and notes go in only when the player turns them on', async () => {
  const { data } = await exportOf({ coords: true, notes: 'Hopper line first.' });
  assert.deepEqual(data.view.origin, [31, -63, 1]);
  assert.deepEqual(Object.keys(data.view.contents).sort(), ['37,-60,7', '38,-60,13']);
  assert.equal(data.notes, 'Hopper line first.');
  assert.equal(data.coords, true);
});

test("a build's name can't add markup to the page", async () => {
  const name = '</title><script>alert(1)</script><img src=x onerror=alert(2)>';
  const { page, data } = await exportOf({ name });
  assert.equal(page.html.match(/<script\b/g).length, 2); // the packed data and the script that unpacks it
  assert.ok(!/<img\b/.test(page.html));
  assert.ok(page.html.includes('<title>&lt;/title&gt;&lt;script&gt;alert(1)&lt;/script&gt;'));
  assert.equal(data.view.name, name); // the viewer escapes it where it shows it
  assert.equal(page.file, 'title script alert(1) script img src=x onerror=alert(2).html');
});

test('the file name works on every system', () => {
  assert.equal(fileName('Iron Farm v2'), 'Iron Farm v2.html');
  assert.equal(fileName('a/b\\c:d*e?f"g|h'), 'a b c d e f g h.html');
  assert.equal(fileName('...'), 'Litescape build.html');
  assert.equal(fileName(''), 'Litescape build.html');
  assert.equal(fileName('x'.repeat(200)), `${'x'.repeat(80)}.html`);
});

test('the page carries every file the viewer loads, and a typical build stays small', async () => {
  const { page, data } = await exportOf();
  for (const f of ['app.js', 'mesher.js', 'order.js', 'i18n.js', 'vendor/three.module.min.js', 'locales/de.js'])
    assert.ok(data.files[f], `${f} is missing`);
  assert.ok(!page.html.includes('src="app.js"') && !page.html.includes('href="style.css"'));
  assert.ok(page.bytes < 1e6, `the cottage's page is ${page.bytes} bytes`);
});
