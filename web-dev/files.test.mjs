import assert from 'node:assert/strict';
import { AsyncLocalStorage } from 'node:async_hooks';
import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { test } from 'node:test';
import { localLists } from '../src/client/resources/web/local-lists.js';

globalThis.self = {};
await import('../src/client/resources/web/fileworker.js');
globalThis.matchMedia = () => ({ matches: false });
const workers = new AsyncLocalStorage();
globalThis.postMessage = (data) => workers.getStore().onmessage({ data });
let fingerprints = 0;
globalThis.Worker = class {
  postMessage(data) {
    this.fingerprint = !data.id;
    if (this.fingerprint) assert.equal(++fingerprints, 1);
    workers.run(this, () => self.onmessage({ data }));
  }
  terminate() {
    if (this.fingerprint) fingerprints--;
  }
};

let session = 0;
async function page(address = '', temporary) {
  const input = {};
  const listeners = {};
  globalThis.document = {
    documentElement: { dataset: { lang: 'en' }, classList: { toggle() {} } },
    querySelector: (selector) => {
      if (selector.includes('litescape-files')) return { content: address };
      if (selector.includes('litescape-temporary')) return temporary;
      return null;
    },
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

function fileLists(storage) {
  return localLists(assert.fail, () => ({
    getItem: (field) => JSON.stringify(storage[field]),
    setItem(field, value) {
      storage[field] = JSON.parse(value);
    },
  }));
}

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

test('sidebar codes extend colliding SHA-256 prefixes in either order', async () => {
  for (const values of [
    ['206104', '238551'],
    ['238551', '206104'],
  ]) {
    const viewer = await page();
    await viewer.pick(...values.map((value) => file(value)));
    const files = await viewer.files();
    assert.deepEqual(files.map((entry) => entry.code).sort(), ['a1c376310', 'a1c37631f']);
    for (const entry of files) assert.ok(entry.digest.startsWith(entry.code));
  }
});

test('retimestamped copies offer each legacy record separately in either order', async () => {
  const shared = 'file:tower.nbt:3:123';
  const copy = 'file:tower.nbt:3:999';
  const later = file('abc', 999);
  for (const reversed of [false, true]) {
    const viewer = await page();
    const storage = { 'litweb.pins': {}, 'litweb.gathered': { [shared]: ['spruce'], [copy]: ['oak'] } };
    const lists = fileLists(storage);
    if (reversed) await viewer.drop(later, right);
    else await viewer.pick(left, right);
    const [chosen, other] = await viewer.files();
    const refreshed = [];
    viewer.hooks.updated = (id) => refreshed.push(id);
    const duplicate = reversed ? left : later;
    await viewer.drop(duplicate, duplicate);
    assert.deepEqual(refreshed, [chosen.id]);
    assert.equal((await viewer.files()).length, 2);
    const records = viewer.legacyRecords(chosen.id, lists);
    assert.deepEqual(
      records.map(({ modified, tick }) => [modified, tick]),
      [
        [999, 'oak'],
        [123, 'spruce'],
      ],
    );
    viewer.moveNotes(other.id, copy, lists);
    viewer.moveNotes(chosen.id, records.find((record) => record.tick === 'oak').key, lists);
    assert.deepEqual(storage['litweb.gathered'], { [shared]: ['spruce'], [`file:${chosen.id}`]: ['oak'] });
    const [remaining] = viewer.legacyRecords(other.id, lists);
    viewer.moveNotes(other.id, remaining.key, lists);
    assert.deepEqual(storage['litweb.gathered'], { [`file:${other.id}`]: ['spruce'], [`file:${chosen.id}`]: ['oak'] });
    assert.deepEqual(viewer.legacyRecords(chosen.id, lists), []);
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
  const lists = fileLists(storage);
  assert.equal(viewer.legacyRecords(chosen.id, lists)[0].note, note.text);
  assert.equal(viewer.legacyRecords(other.id, lists)[0].key, legacy);
  const newer = { at: [4, 5, 6], text: 'New note' };
  storage['litweb.pins'][key] = [newer];
  storage['litweb.gathered'][key] = ['wood', 'stone'];
  viewer.moveNotes(chosen.id, legacy, lists);
  viewer.moveNotes(other.id, legacy, lists);
  const moved = storage['litweb.pins'][key];
  for (const pin of moved) assert.match(pin.localId, /^[a-f0-9]{32}$/);
  assert.notEqual(moved[0].localId, moved[1].localId);
  const expected = [
    { ...newer, localId: moved[0].localId },
    { ...note, localId: moved[1].localId },
  ];
  assert.deepEqual(storage['litweb.pins'], { [key]: expected });
  assert.deepEqual(lists.pinsForTransfer(key), [newer, note]);
  assert.deepEqual(storage['litweb.gathered'], { [key]: ['wood', 'stone', 'pin:1,2,3'] });
  const next = await page();
  await next.pick(left, right);
  const [same, different] = await next.files();
  assert.deepEqual(storage['litweb.pins'][`file:${same.id}`], expected);
  assert.equal(storage['litweb.gathered'][`file:${different.id}`], undefined);
});

test('the first view can finish while the next fingerprint in the batch is pending', async () => {
  const viewer = await page();
  const bytes = await readFile(new URL('../src/gametest/resources/litescape/cottage.litematic', import.meta.url));
  const cottage = new File([bytes], 'Cottage.litematic');
  const next = file('abc');
  const started = Promise.withResolvers();
  const finish = Promise.withResolvers();
  next.arrayBuffer = () => {
    started.resolve();
    return finish.promise;
  };
  let view;
  viewer.hooks.listed = (id) => {
    if (id) view = viewer.api(`/api/view?id=${encodeURIComponent(id)}`);
  };
  const batch = viewer.pick(cottage, next);
  await started.promise;
  assert.equal((await view).id, (await viewer.files())[0].id);
  finish.resolve(await left.arrayBuffer());
  await batch;
  assert.equal((await viewer.files()).length, 2);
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
  assert.deepEqual(viewer.legacyRecords('https://example.com/s/build'), []);
  assert.deepEqual(viewer.opened, []);
});

test('only a temporary file session recovers a refused reload and clears the warning on retry', async (t) => {
  globalThis.location = 'https://example.com/view';
  const original = await readFile(new URL('../src/gametest/resources/litescape/cottage.litematic', import.meta.url));
  const prepared = {
    content: original.toString('base64'),
    dataset: { digest: createHash('sha256').update(original).digest('hex') },
    remove: t.mock.fn(),
  };
  const fetch = t.mock.method(globalThis, 'fetch', async () => new Response(null, { status: 404 }));
  for (const temporary of [null, prepared]) {
    fetch.mock.resetCalls();
    const viewer = await page('/original', temporary);
    const remove = t.mock.fn();
    const toast = t.mock.fn(() => ({ remove }));
    const reload = () => viewer.api('/api/view?id=https://example.com/original');
    if (temporary) {
      assert.match(viewer.retention, /close this window/);
      assert.ok((await reload()).size);
      assert.equal(prepared.remove.mock.callCount(), 1);
      assert.equal(fetch.mock.callCount(), 0);
    } else assert.ok(!viewer.retention);
    assert.equal(viewer.recoverReload(new Error('unrelated'), toast), false);
    await assert.rejects(reload(), (error) => {
      assert.equal(viewer.recoverReload(error, toast), !!temporary);
      return true;
    });
    if (temporary) {
      const [, message, options] = toast.mock.calls[0].arguments;
      assert.match(message, /shared link/);
      assert.equal(options.action, 'Try again');
      const click = t.mock.fn();
      document.getElementById = (id) => id === 'act-refresh' && { click };
      options.run();
      assert.equal(click.mock.callCount(), 1);
    } else assert.equal(toast.mock.callCount(), 0);
    await assert.rejects(reload(), /doesn't exist/);
    assert.equal(fetch.mock.callCount(), 2);
    assert.equal(remove.mock.callCount(), Number(!!temporary));
  }
});
