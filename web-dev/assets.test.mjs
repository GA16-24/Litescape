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
