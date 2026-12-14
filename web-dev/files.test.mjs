import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { test } from 'node:test';

globalThis.self = {};
await import('../src/client/resources/web/fileworker.js');
globalThis.matchMedia = () => ({ matches: false });
let active = 0;
globalThis.Worker = class {
  constructor() {
    assert.equal(++active, 1);
  }
  postMessage(data) {
    globalThis.postMessage = (message) => this.onmessage({ data: message });
    self.onmessage({ data });
  }
  terminate() {
    active--;
  }
};

let session = 0;
async function page(address = '') {
  const input = {};
  const listeners = {};
  globalThis.document = {
    documentElement: { dataset: { lang: 'en' }, classList: { toggle() {} } },
    querySelector: (selector) => (selector.includes('litescape-files') ? { content: address } : null),
    createElement: () => input,
  };
  globalThis.addEventListener = (name, listener) => {
    listeners[name] = listener;
  };
  const viewer = await import(`../src/client/resources/web/files.js?session=${++session}`);
  const opened = [];
  const errors = [];
  viewer.hooks.listed = (id) => {
    if (id) opened.push(id);
  };
  viewer.hooks.refused = (error) => errors.push(error);
  return {
    ...viewer,
    opened,
    errors,
    files: async () => (await viewer.api('/api/state')).files,
    pick(...files) {
      input.files = files;
      input.value = 'picked';
      const added = input.onchange();
      assert.equal(input.value, '');
      return added;
    },
    drop: (...files) => listeners.drop({ preventDefault() {}, dataTransfer: { types: ['Files'], files } }),
  };
}

const file = (bytes, lastModified = 123) => new File([bytes], 'tower.nbt', { lastModified });
const left = file('abc');
const right = file('adc');

test('picker and drop identify every byte, not the path, metadata or order', async () => {
  const bytes = new Uint8Array(2 ** 21);
  const original = file(bytes);
  bytes[2 ** 20] = 1;
  const changed = file(bytes);
  const first = await page();
  await first.pick(original, changed, original);
  const [one, two] = await first.files();
  assert.notEqual(one.id, two.id);
  assert.equal(two.digest, createHash('sha256').update(bytes).digest('hex'));
  assert.deepEqual(first.opened, [one.id]);
  await first.drop(file(bytes, 999));
  assert.equal((await first.files()).length, 2);
  assert.equal(first.opened.at(-1), two.id);
  const next = await page();
  await next.drop(changed, original);
  await next.pick(original);
  assert.deepEqual(
    (await next.files()).map((item) => item.id),
    [two.id, one.id],
  );
  assert.deepEqual(next.opened, [two.id, one.id]);
});

test('a retimestamped copy keeps earlier recovery choices in either order and moves only the offered one', async () => {
  const shared = 'file:tower.nbt:3:123';
  const copy = 'file:tower.nbt:3:999';
  const later = file('abc', 999);
  for (const reversed of [false, true]) {
    const viewer = await page();
    const storage = {
      'litweb.pins': { [shared]: [{ at: [1, 2, 3], text: 'Oak' }] },
      'litweb.gathered': { [shared]: ['wood'] },
    };
    const stored = (field) => storage[field];
    const store = (field, value) => {
      storage[field] = value;
    };
    if (reversed) await viewer.drop(later, right);
    else await viewer.pick(left, right);
    const [chosen, other] = await viewer.files();
    const refreshed = [];
    viewer.hooks.updated = (id) => refreshed.push([id, viewer.legacyKey(id, stored)]);
    const duplicate = reversed ? left : later;
    await viewer.drop(duplicate, duplicate);
    assert.deepEqual(refreshed, [[chosen.id, shared]]);
    assert.equal((await viewer.files()).length, 2);
    const offered = viewer.legacyKey(chosen.id, stored);
    assert.equal(offered, shared);
    storage['litweb.gathered'][copy] = ['stone'];
    viewer.moveNotes(other.id, copy, stored, store);
    viewer.moveNotes(chosen.id, offered, stored, store);
    assert.deepEqual(storage['litweb.gathered'], { [copy]: ['stone'], [`file:${chosen.id}`]: ['wood'] });
    assert.deepEqual(storage['litweb.pins'], { [`file:${chosen.id}`]: [{ at: [1, 2, 3], text: 'Oak' }] });
    assert.equal(viewer.legacyKey(other.id, stored), undefined);
    assert.equal(viewer.legacyKey(chosen.id, stored), copy);
  }
});

test('older metadata-only notes and ticks move only to the build chosen, once', async () => {
  const legacy = 'file:tower.nbt:3:123';
  const note = { at: [1, 2, 3], text: 'Old note' };
  const storage = { 'litweb.pins': { [legacy]: [note] }, 'litweb.gathered': { [legacy]: ['pin:1,2,3', 'stone'] } };
  const viewer = await page();
  await viewer.drop(right, left);
  const [other, chosen] = await viewer.files();
  const key = `file:${chosen.id}`;
  const stored = (field) => structuredClone(storage[field]);
  assert.equal(viewer.legacyKey(chosen.id, stored), legacy);
  assert.equal(viewer.legacyKey(other.id, stored), legacy);
  const newer = { at: [4, 5, 6], text: 'New note' };
  storage['litweb.pins'][key] = [newer];
  storage['litweb.gathered'][key] = ['wood', 'stone'];
  const move = (id) =>
    viewer.moveNotes(id, legacy, stored, (field, value) => {
      storage[field] = value;
    });
  move(chosen.id);
  move(other.id);
  assert.deepEqual(storage['litweb.pins'], { [key]: [newer, note] });
  assert.deepEqual(storage['litweb.gathered'], { [key]: ['wood', 'stone', 'pin:1,2,3'] });
  const next = await page();
  await next.pick(left, right);
  const [same, different] = await next.files();
  assert.deepEqual(storage['litweb.pins'][`file:${same.id}`], [newer, note]);
  assert.equal(storage['litweb.gathered'][`file:${different.id}`], undefined);
});

test('a later import or sidebar selection wins without losing a pending file', async () => {
  const viewer = await page();
  const slow = file('abc');
  const start = Promise.withResolvers();
  const finish = Promise.withResolvers();
  slow.arrayBuffer = () => {
    start.resolve();
    return finish.promise;
  };
  const pending = viewer.pick(slow);
  await start.promise;
  const latest = viewer.drop(right);
  finish.resolve(await left.arrayBuffer());
  await Promise.all([pending, latest]);
  const files = await viewer.files();
  assert.equal(files.length, 2);
  assert.deepEqual(viewer.opened, [files[1].id]);
  const another = viewer.drop(file('xyz'));
  viewer.cancelAutoOpen();
  await another;
  assert.equal((await viewer.files()).length, 3);
  assert.equal(viewer.opened.length, 1);
});

test('an oversized or unreadable file cannot poison the queue or become another build', async () => {
  const viewer = await page();
  const huge = { name: 'big.schem', size: 2 ** 26 + 1 };
  const missing = file('abc');
  missing.arrayBuffer = async () => {
    throw new Error('gone');
  };
  const mutable = file('abc');
  await viewer.drop(huge, missing, mutable);
  assert.match(viewer.errors[0], /too large/);
  assert.match(viewer.errors[1], /changed/);
  const files = await viewer.files();
  assert.equal(files.length, 1);
  assert.deepEqual(viewer.opened, [files[0].id]);
  mutable.arrayBuffer = () => right.arrayBuffer();
  await assert.rejects(viewer.api(`/api/view?id=${files[0].id}`), /changed/);
});

test('a hosted file still uses its address and ignores local drops', async () => {
  globalThis.location = 'https://example.com/view';
  const viewer = await page('/s/build');
  await viewer.drop(left);
  assert.deepEqual(
    (await viewer.files()).map((item) => item.id),
    ['https://example.com/s/build'],
  );
  assert.equal(viewer.legacyKey('https://example.com/s/build'), undefined);
  assert.deepEqual(viewer.opened, []);
});
