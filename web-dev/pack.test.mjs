import assert from 'node:assert/strict';
import { resolveObjectURL } from 'node:buffer';
import test from 'node:test';
import { slots } from '../src/client/resources/web/atlas.js';
import { readPack } from '../src/client/resources/web/pack.js';
import { png, zip } from './zip.mjs';

const pack = (files, stored) => readPack(new Blob([zip(files, stored)]));
const at = (id) => `assets/minecraft/textures/${id}.png`;
const bytes = async (blob) => Buffer.from(await blob.arrayBuffer());
const RED = png(16, 16, [255, 0, 0]);
const BLUE = png(16, 16, [0, 0, 255]);

test('reads textures out of a jar or pack by sprite id, packed or stored', async () => {
  const p = await pack(
    {
      [at('block/stone')]: RED,
      [at('item/redstone')]: BLUE,
      [at('painting/alban')]: BLUE,
      'assets/some_mod/textures/block/cog.png': RED,
      'assets/minecraft/models/block/stone.json': Buffer.from('{}'),
    },
    [at('item/redstone')],
  );
  assert.deepEqual(await bytes(await p.png('minecraft:block/stone')), RED);
  assert.deepEqual(await bytes(await p.png('minecraft:item/redstone')), BLUE);
  assert.ok(p.has('minecraft:alban'), "a painting's sprite has no folder");
  assert.ok(p.has('some_mod:block/cog'));
  assert.equal(p.has('minecraft:block/dirt'), false);
  assert.equal(await p.png('minecraft:block/dirt'), null);
});

test('the viewer unpacks the right texture for each namespace and falls back for missing sprites', async (t) => {
  const assets = await import('../src/client/resources/web/assets.js?pack');
  const mod = 'assets/some_mod/textures/block/stone.png';
  assets.useLook('open');
  assets.usePack(await pack({ [at('block/stone')]: RED, [mod]: BLUE }, [mod]));
  t.after(() => assets.usePack(null));
  await assets.unpack(['minecraft:block/stone', 'some_mod:block/stone', 'other:block/stone']);
  assert.deepEqual(await bytes(resolveObjectURL(assets.textureUrl('minecraft:block/stone'))), RED);
  assert.deepEqual(await bytes(resolveObjectURL(assets.textureUrl('some_mod:block/stone'))), BLUE);
  assert.equal(assets.textureUrl('other:block/stone'), 'tex/other/block/stone.png');
});

test('a pack zipped with its folder works, and the pack itself comes before its overlays', async () => {
  assert.ok((await pack({ [`My Pack/${at('block/stone')}`]: RED })).has('minecraft:block/stone'));
  for (const files of [
    { [`overlay_42/${at('block/stone')}`]: BLUE, [at('block/stone')]: RED },
    { [at('block/stone')]: RED, [`overlay_42/${at('block/stone')}`]: BLUE },
  ])
    assert.deepEqual(await bytes(await (await pack(files)).png('minecraft:block/stone')), RED);
});

test('says why a file is no use', async () => {
  await assert.rejects(readPack(new Blob(['hello'])), { message: 'not-zip' });
  await assert.rejects(readPack(new Blob([])), { message: 'not-zip' });
  await assert.rejects(pack({ 'fabric.mod.json': Buffer.from('{}') }), { message: 'no-textures' });
  await assert.rejects(pack({ [at('gui/icons')]: RED }), { message: 'no-textures' });
});

test('a pack of only items or entities counts', async () => {
  for (const id of ['item/stick', 'entity/chest/normal'])
    assert.ok((await pack({ [at(id)]: RED })).has(`minecraft:${id}`));
});

test("a texture that unpacks to far more than any image isn't read, whatever size the file says", async () => {
  const bomb = zip({ [at('block/stone')]: Buffer.alloc(17e6), [at('block/dirt')]: RED });
  bomb.writeUInt32LE(100, bomb.indexOf('PK\x01\x02') + 24);
  const p = await readPack(new Blob([bomb]));
  assert.equal(await p.png('minecraft:block/stone'), null);
  assert.deepEqual(await bytes(await p.png('minecraft:block/dirt')), RED);
});

test('a damaged texture counts as missing, and a cut-off file does no harm', async () => {
  const whole = zip({ [at('block/stone')]: RED, [at('block/dirt')]: BLUE });
  const bad = Buffer.from(whole);
  bad.fill(0xff, 30 + at('block/stone').length, 30 + at('block/stone').length + 20);
  assert.equal(await (await readPack(new Blob([bad]))).png('minecraft:block/stone'), null);
  for (let n = 0; n < whole.length; n += 7) await readPack(new Blob([whole.subarray(n)])).catch(() => {});
});

test("textures take their image's resolution in the atlas, within limits", () => {
  const tex = [
    { w: 16, h: 16 },
    { w: 64, h: 64 },
    { w: 16, h: 16 },
    { w: 2048, h: 100, img: {} },
  ];
  const imgs = [{ width: 32 }, { width: 1024 }, null, { width: 2048 }];
  const sizes = (max) => slots(tex, imgs, max).map((s) => `${s.w}×${s.h}`);
  assert.deepEqual(sizes(4096), ['32×32', '256×256', '16×16', '2048×100']); // 4× at most
  // Sheets of signs and entities are in the view at the pack's own size. Those shrink to fit, not the blocks.
  const sheets = Array(20).fill({ w: 2048, h: 2048 });
  const fit = slots([{ w: 16, h: 16 }, ...sheets], [{ width: 512 }, ...sheets.map((x) => ({ width: x.w }))], 2048);
  assert.deepEqual([fit[0].w, fit[1].w], [64, 256]);
  assert.deepEqual(slots([{ w: 16, h: 16 }], [{ width: 8 }], 4096), [{ w: 8, h: 8 }]);
});
