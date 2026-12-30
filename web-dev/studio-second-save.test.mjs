import assert from 'node:assert/strict';
import { hash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { gunzipSync } from 'node:zlib';
import { nbt, pack, short } from '../desktop/nbt-fixture.mjs';
import { openTable } from '../desktop/openlook.js';
import { blockAt, counts, toDense } from '../src/client/resources/web/sections.js';
import { allStates } from '../src/client/resources/web/shapes/index.js';
import { studioDesktop } from './studio-desktop.mjs';

const chest = 'minecraft:chest';
const trapped = 'minecraft:trapped_chest';
const oak = 'minecraft:oak_planks';
const spruce = 'minecraft:spruce_planks';

// Build the expected file without consulting Studio's palette, edit history or NBT reader.
// A full uncompressed comparison also covers the tag widths and inventories omitted from the view.
function shelves(container, plank = oak, moved = false) {
  function region(x, name) {
    const changed = x < 0 && plank === spruce;
    const palette = [
      { Name: 'minecraft:air' },
      { Name: oak },
      { Name: container, Properties: { facing: 'south', type: 'single', waterlogged: 'false' } },
      { Name: 'minecraft:oak_wall_sign', Properties: { facing: 'south', waterlogged: 'false' } },
    ];
    if (changed) palette.push({ Name: spruce });
    // Scene cell 38 is the west region's local cell 20. Adding spruce widens only that region to three bits.
    const cells = [...Array(12).fill(1), 0, 0, 0, 0, 1, 0, 0, 2, changed ? 4 : 1, 1, 3, 0];
    if (moved && x < 0) {
      cells[20] = 0;
      cells[14] = 1;
    }
    const stock = {
      id: container,
      x: 1,
      y: 1,
      z: 1,
      Items: [
        {
          Slot: 0,
          id: 'minecraft:diamond',
          count: 8 + x,
          components: { 'minecraft:custom_data': { rank: short(x), key: 2n ** 57n + BigInt(x) } },
        },
        { Slot: 26, id: 'minecraft:apple', count: 20 + x },
      ],
    };
    const side = (label) => ({ messages: [JSON.stringify({ text: name + label }), '""', '""', '""'] });
    const sign = { id: 'minecraft:sign', x: 4, y: 1, z: 1, front_text: side(' front'), back_text: side(' 背面') };
    return {
      Position: { x, y: 10, z: 5 },
      Size: { x: 6, y: 2, z: 2 },
      BlockStatePalette: palette,
      BlockStates: pack(cells, changed ? 3 : 2),
      TileEntities: x < 0 ? [stock, sign] : [sign, stock],
    };
  }
  return nbt({
    Version: 6,
    SubVersion: 1,
    MinecraftDataVersion: 3953,
    Metadata: {
      Name: 'Shelves',
      RegionCount: 2,
      TotalBlocks: 34,
      TotalVolume: 48,
      EnclosingSize: { x: 12, y: 2, z: 2 },
    },
    Regions: { West: region(-6, 'West'), East: region(0, 'East') },
  });
}

const noop = () => {};

// Give the real workspace and toolbar a place to render. Drive them through their public actions.
function element(move) {
  return {
    dataset: {},
    children: [],
    classList: { add: noop, toggle: noop, contains: () => false },
    querySelector(selector) {
      if (selector === '#st-move') return move;
      return selector.includes(':focus') ? null : element();
    },
    get innerHTML() {
      return this.html;
    },
    set innerHTML(html) {
      this.html = html;
      if (html.includes('st-readout')) this.children = [{ ...element(), children: [{}, {}, {}] }, element()];
    },
    append: noop,
    setAttribute: noop,
    getAttribute: () => null,
    focus: noop,
    showModal() {
      this.open = true;
    },
    close() {
      this.open = false;
    },
    replaceChildren: noop,
  };
}

async function editor(t, { source, api, sections }) {
  t.after(() => {
    delete globalThis.document;
    delete globalThis.window;
    delete globalThis.getComputedStyle;
    delete globalThis.matchMedia;
    delete globalThis.ResizeObserver;
  });
  const field = () => ({ valueAsNumber: 0, focus: noop, select: noop });
  const move = { elements: { X: field(), Y: field(), Z: field() } };
  globalThis.document = {
    documentElement: { dataset: { lang: 'en' } },
    getElementById: element,
    createElement: () => element(move),
  };
  globalThis.window = { navigation: { entries: () => [], currentEntry: { index: 0 }, addEventListener: noop } };
  globalThis.getComputedStyle = () => ({ getPropertyValue: () => '' });
  globalThis.matchMedia = () => ({ matches: false, addEventListener: noop });
  globalThis.ResizeObserver = class {
    observe() {}
  };
  const { workspace } = await import('../src/client/resources/web/studio.js');
  const S = { measure: [], layerMode: 'all', layerY: 0 };
  const saves = [];
  async function checkSource({ id, modified, revision }) {
    const checked = await api(`api/file/check?id=${id}&modified=${modified}&revision=${revision}`);
    assert.equal(checked.revision, revision);
  }
  // Simulate a completed all-visible mesh. Only opening a file supplies a listing and commits a new base.
  async function draw(data, listing) {
    if (listing) {
      await checkSource(data);
      S.desc = { id: data.id };
      S.raw = { data };
    }
    S.data = data;
    S.vis = data.sec.data;
    const cells = counts(data.sec, data.palette.length);
    data.mats = data.palette.map((entry, i) => {
      entry.mid = i;
      return { n: entry.n, name: entry.n, cells: cells[i], pal: [i] };
    });
  }
  await draw(source, true);
  const studio = workspace({
    S,
    canvas: { ...element(), parentElement: element() },
    icon: {},
    esc: String,
    matIcon: noop,
    nameOf: String,
    file: () => S.desc.id,
    scale: () => 1,
    replacing: () => false,
    layerRange: () => [0, 1],
    measure: noop,
    bounds: noop,
    grid: noop,
    preview: noop,
    error: (error) => {
      throw error;
    },
    sectionsOf: sections,
    draw,
    checkSource,
    blockInfo: (id) => api(`api/block?n=${encodeURIComponent(id)}`),
    async api(path, options) {
      const response = await api(path, options);
      const url = new URL(path, 'litescape-app://viewer/');
      if (url.pathname === '/api/file/save')
        saves.push({ query: url.searchParams, body: JSON.parse(options.body), receipt: response });
      return response;
    },
  });
  const enabled = (title) => studio.tools.commands().some((c) => c.title === title);
  const grid = () => Array.from(toDense(S.data.sec), (p) => S.data.palette[p].n);
  return { studio, S, saves, move, enabled, grid };
}

test('Studio uses the reopened chest copy for a second save after Undo and Redo', async (t) => {
  const original = shelves(chest);
  const table = openTable(allStates(['air', 'oak_planks', 'spruce_planks', 'chest', 'trapped_chest', 'oak_wall_sign']));
  const desktop = await studioDesktop(t, original, table);
  const { studio, S, saves, enabled, grid } = await editor(t, desktop);
  async function save(name, expected) {
    const path = desktop.saveAs(name);
    const before = S.desc.id;
    const index = saves.length;
    assert.ok(enabled('Review copy'));
    await studio.action('review');
    await studio.action('save');
    assert.equal(saves.length, index + 1);
    assert.equal(S.desc.id, before);
    const { receipt } = saves[index];
    assert.equal(receipt.name, name);
    const bytes = readFileSync(path);
    assert.equal(receipt.revision, hash('sha256', bytes));
    assert.notEqual(receipt.id, before);
    assert.deepEqual(gunzipSync(bytes), gunzipSync(expected));
    await studio.action('reopen');
    assert.equal(S.desc.id, receipt.id);
    assert.deepEqual(readFileSync(desktop.file), original);
    assert.deepEqual(readFileSync(path), bytes);
    assert.ok(!enabled('Undo') && !enabled('Redo') && !enabled('Review copy'));
    return { path, bytes, receipt };
  }
  studio.tools.pick([1, 65, 1]);
  await studio.action('whole');
  await studio.replace(chest, trapped);
  await studio.action('apply');
  const a = await save('A.litematic', shelves(trapped));
  const first = grid();
  assert.equal(first[37], trapped);
  assert.equal(first[43], trapped);
  assert.equal(first[38], oak);
  const from = blockAt(S.data.sec, 38);
  studio.tools.pick([2, 65, 1]);
  await studio.replace(oak, spruce);
  await studio.action('apply');
  const second = first.with(38, spruce);
  assert.deepEqual(grid(), second);
  await studio.action('undo');
  assert.deepEqual(grid(), first);
  assert.equal(S.desc.id, a.receipt.id);
  assert.ok(!enabled('Undo') && enabled('Redo') && !enabled('Review copy'));
  await studio.action('redo');
  assert.deepEqual(grid(), second);
  await save('B.litematic', shelves(trapped, spruce));
  assert.equal(saves.length, 2);
  const { query, body } = saves[1];
  assert.equal(query.get('id'), a.receipt.id);
  assert.equal(query.get('modified'), String(a.receipt.modified));
  assert.deepEqual(body, {
    studio: true,
    stored: 1,
    revision: hash('sha256', a.bytes),
    states: [],
    cells: [[from, spruce, '', [38]]],
  });
  assert.deepEqual(grid(), second);
  assert.deepEqual(readFileSync(a.path), a.bytes);
});

test('Studio saves only the first Move after a refused return, retry and Undo', async (t) => {
  const original = shelves(chest);
  const table = openTable(allStates(['air', 'oak_planks', 'chest', 'oak_wall_sign']));
  const desktop = await studioDesktop(t, original, table);
  const { id, modified } = desktop.source;
  const source = { studio: true, revision: hash('sha256', original), states: [] };
  // In the 12-wide scene the west plank moves one row from 38 to 26. West itself is six wide.
  const out = [[0, 0, -1], [38]];
  const back = [[0, 0, 1], [26]];
  const first = {
    ...source,
    stored: 2,
    cells: [
      [1, 'minecraft:air', '', [38]],
      [0, oak, '', [26]],
    ],
    shifts: { steps: [out], paint: [] },
  };
  const home = { ...source, stored: 0, cells: [], shifts: { steps: [out, back], paint: [] } };
  const previews = [];
  const { studio, S, saves, move, enabled, grid } = await editor(t, {
    ...desktop,
    async api(path, options) {
      const url = new URL(path, 'litescape-app://viewer/');
      if (url.pathname === '/api/file/move') {
        assert.equal(url.searchParams.get('id'), id);
        assert.equal(url.searchParams.get('modified'), String(modified));
        previews.push(JSON.parse(options.body));
        // Drop the outbound step in transit once. Desktop must refuse to carry air back.
        if (previews.length === 2) {
          const body = JSON.parse(options.body);
          body.shifts.steps.shift();
          return desktop.api(path, { ...options, body: JSON.stringify(body) });
        }
      }
      return desktop.api(path, options);
    },
  });
  const before = grid();
  const moved = before.with(38, 'minecraft:air').with(26, oak);
  function preview(z) {
    studio.action('move');
    move.elements.Z.valueAsNumber = z;
    return move.onsubmit({ preventDefault: noop });
  }
  studio.tools.pick([2, 65, 1]);
  await preview(-1);
  assert.ok(enabled('Apply'));
  await studio.action('apply');
  assert.deepEqual(grid(), moved);
  await assert.rejects(preview(1), /Move supports simple blocks without attached data/);
  assert.ok(!enabled('Apply') && enabled('Review copy'));
  assert.deepEqual(grid(), moved);
  await preview(1);
  assert.deepEqual(previews, [first, home, home]);
  assert.ok(enabled('Apply'));
  await studio.action('apply');
  assert.deepEqual(grid(), before);
  assert.ok(!enabled('Review copy'));
  await studio.action('undo');
  assert.deepEqual(grid(), moved);
  const copy = desktop.saveAs('Moved.litematic');
  await studio.action('review');
  await studio.action('save');
  assert.equal(saves.length, 1);
  assert.equal(saves[0].query.get('id'), id);
  assert.equal(saves[0].query.get('modified'), String(modified));
  assert.deepEqual(saves[0].body, first);
  assert.deepEqual(gunzipSync(readFileSync(copy)), gunzipSync(shelves(chest, oak, true)));
  await studio.action('reopen');
  assert.equal(S.desc.id, saves[0].receipt.id);
  assert.deepEqual(grid(), moved);
  assert.deepEqual(readFileSync(desktop.file), original);
});
