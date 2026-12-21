import assert from 'node:assert/strict';
import test from 'node:test';

const ASSETS = '../src/client/resources/web/assets.js';
const STONE = 'minecraft:block/stone';

test('a page with a game behind it asks the game for textures and skins', async () => {
  const a = await import(ASSETS);
  assert.equal(a.textureUrl(STONE), 'tex/minecraft/block/stone');
  assert.equal(a.skinUrl('a b'), 'api/skin?uuid=a%20b');
  assert.equal(a.useLook(undefined), false); // the mod and older apps name no look
  for (const bad of [undefined, '', 'stone', 'minecraft:block/a)b', "minecraft:a'b"])
    assert.equal(a.textureUrl(bad), '');
});

test('without a game the page loads the open look and no skins', async () => {
  const a = await import(ASSETS);
  assert.equal(a.useLook('open'), true);
  assert.equal(a.useLook('open'), false); // every state poll names the look; only a change reloads the view
  assert.equal(a.textureUrl(STONE), 'tex/minecraft/block/stone.png');
  assert.equal(a.textureUrl('litescape:unknown'), '');
  assert.equal(a.textureUrl('litescape:paletted/1a2b'), 'tex/litescape/paletted/1a2b.png');
  assert.equal(a.skinUrl('x'), '');
  assert.equal(a.useLook(undefined), true);
  assert.equal(a.textureUrl(STONE), 'tex/minecraft/block/stone');
});

test('an exported page loads only the textures it carries, whichever look they are', async () => {
  globalThis.litescapeExport = { tex: { [STONE]: 'data:image/png;base64,AA' } };
  const a = await import(`${ASSETS}?export`);
  delete globalThis.litescapeExport;
  assert.equal(a.useLook('open'), false);
  assert.equal(a.textureUrl(STONE), 'data:image/png;base64,AA');
  assert.equal(a.textureUrl('minecraft:block/dirt'), '');
  assert.equal(a.skinUrl('x'), '');
});

test("a visitor's own file comes first, and what it lacks comes from the open look", async () => {
  const a = await import(`${ASSETS}?own`);
  a.useLook('open');
  a.usePack({ png: async (id) => (id === STONE ? new Blob(['png']) : null) });
  await a.unpack([STONE, 'minecraft:block/dirt']);
  assert.match(a.textureUrl(STONE), /^blob:/);
  assert.equal(a.textureUrl('minecraft:block/dirt'), 'tex/minecraft/block/dirt.png');
  a.useLook(undefined); // the desktop app found the game's textures
  assert.equal(a.textureUrl(STONE), 'tex/minecraft/block/stone');
  a.useLook('open');
  a.usePack(null);
  await a.unpack([STONE]);
  assert.equal(a.textureUrl(STONE), 'tex/minecraft/block/stone.png');
});

test("a texture loaded before the file had its turn doesn't stay", async () => {
  globalThis.Image = class {
    set src(url) {
      this.url = url;
      queueMicrotask(() => this.onload());
    }
  };
  const a = await import(`${ASSETS}?late`);
  a.useLook('open');
  a.usePack({ png: async () => new Blob(['png']) });
  assert.equal((await a.loadImage(STONE)).url, 'tex/minecraft/block/stone.png'); // a block replaced in the view
  await a.unpack([STONE]); // and put back
  assert.match((await a.loadImage(STONE)).url, /^blob:/);
  delete globalThis.Image;
});

test('local files can use demo textures without skins or losing personal overrides', async () => {
  const a = await import(`${ASSETS}?demo`);
  a.useLook('open', true);
  assert.equal(a.textureUrl(STONE), 'tex/minecraft/block/stone');
  assert.equal(a.textureUrl('litescape:unknown'), '');
  assert.equal(a.skinUrl('x'), '');
  a.usePack({ png: async (id) => (id === STONE ? new Blob(['png']) : null) });
  await a.unpack([STONE, 'minecraft:block/dirt']);
  assert.match(a.textureUrl(STONE), /^blob:/);
  assert.equal(a.textureUrl('minecraft:block/dirt'), 'tex/minecraft/block/dirt');
  a.usePack(null);
  assert.equal(a.textureUrl(STONE), 'tex/minecraft/block/stone');
});
