import assert from 'node:assert/strict';
import { test } from 'node:test';
import { browserNames, importLanguage, officialLink } from '../src/client/resources/web/browser-names.js';
import { hasName, matches, nameLoader, nameOf, useNames } from '../src/client/resources/web/names.js';
import { localizedNames } from '../src/client/resources/web/official-names.js';
import { MC_LOCALE } from '../src/client/resources/web/translate.js';

const oak = 'minecraft:oak_planks';
const circuit = 'minecraft:repeater';
const en = { [oak]: 'English oak', [circuit]: 'English circuit' };

test('no storage or launcher leaves a visible recovery path for exported English copies, without calling out', async (t) => {
  const network = t.mock.method(globalThis, 'fetch', () => {
    throw Error('Unexpected network access');
  });
  t.after(() => useNames({}));
  for (const code of Object.values(MC_LOCALE)) {
    const loader = nameLoader(() => browserNames(code, { ...en }, en));
    await loader.load();
    assert.ok(loader.recovery);
    assert.equal(nameOf(oak), en[oak]);
    assert.equal(hasName(oak), code === 'en_us');
    assert.ok(matches(circuit, 'english circuit'));
    assert.ok(matches(oak, oak));
    assert.equal(
      new URL(officialLink(code)).host,
      code === 'en_us' ? 'piston-data.mojang.com' : 'resources.download.minecraft.net',
    );
    await assert.rejects(importLanguage(code, new Blob(['{}'])), /Wrong language/);
  }
  await assert.rejects(importLanguage('zh_cn', new Blob([new Uint8Array(2 ** 21 + 1)])), /Too large/);
  assert.equal(network.mock.callCount(), 0);
});

test('a verified map replaces English fallbacks but preserves translated overrides, mod labels and saved data', () => {
  const saved = Object.freeze({ ...en, [circuit]: 'custom', 'other:oak_planks': 'modded' });
  assert.deepEqual(localizedNames(saved, en, { [oak]: 'localized', [circuit]: 'standard' }), {
    [oak]: 'localized',
    [circuit]: 'custom',
    'other:oak_planks': 'modded',
  });
  assert.equal(saved[oak], 'English oak');
});

test('import invalidates even a partial map and ignores late cache misses', async (t) => {
  t.after(() => useNames({}));
  const requests = [];
  const loader = nameLoader(() => new Promise((resolve) => requests.push(resolve)));
  const first = loader.load();
  loader.invalidate();
  const second = loader.load();
  requests[1]({ names: { [oak]: 'translated' }, english: en });
  await second;
  requests[0]({ names: { [circuit]: 'partial' }, download: true });
  await first;
  assert.equal(loader.recovery, undefined);
  assert.equal(nameOf(oak), 'translated');
  assert.ok(matches(oak, 'english oak'));
});
