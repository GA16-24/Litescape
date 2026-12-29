import assert from 'node:assert/strict';
import fs from 'node:fs';
import { test } from 'node:test';
import vm from 'node:vm';

const source = fs.readFileSync(new URL('./drop.cjs', import.meta.url), 'utf8');

function makeStorage(initial = {}) {
  const map = new Map(Object.entries(initial));
  return {
    getItem: (k) => (map.has(k) ? map.get(k) : null),
    setItem: (k, v) => map.set(k, String(v)),
    dump: () => Object.fromEntries(map),
  };
}

function loadDrop(url, { isSubframe = false, local = {}, session = {}, prefs = { theme: 'dark', lang: 'ja' } } = {}) {
  const listeners = new Map();
  const exposed = {};
  const sent = [];
  const invoked = [];
  const syncCalls = [];
  const localStorage = makeStorage(local);
  const sessionStorage = makeStorage(session);
  const pill = { textContent: '', style: {} };
  const overlay = {
    id: '',
    isConnected: false,
    firstChild: pill,
    style: {},
    setAttribute() {},
    append(child) {
      this.firstChild = child;
    },
  };
  let created = 0;
  const document = {
    documentElement: {
      dataset: {},
      style: { setProperty() {} },
    },
    body: {
      append(node) {
        node.isConnected = true;
      },
    },
    createElement() {
      created++;
      return created === 1 ? overlay : pill;
    },
  };
  const sandbox = {
    document,
    location: new URL(url),
    localStorage,
    sessionStorage,
    addEventListener(type, fn) {
      if (!listeners.has(type)) listeners.set(type, []);
      listeners.get(type).push(fn);
    },
    require(name) {
      assert.equal(name, 'electron');
      return {
        contextBridge: {
          exposeInMainWorld(key, api) {
            exposed[key] = api;
          },
        },
        ipcRenderer: {
          send(channel, ...args) {
            sent.push([channel, ...args]);
          },
          sendSync(channel) {
            syncCalls.push(channel);
            return prefs;
          },
          invoke(channel, ...args) {
            invoked.push([channel, ...args]);
            return Promise.resolve({ channel, args });
          },
        },
        webFrame: { getZoomFactor: () => 1 },
        webUtils: { getPathForFile: (f) => f.path },
      };
    },
  };
  sandbox.globalThis = sandbox;
  sandbox.top = isSubframe ? {} : sandbox;
  vm.runInNewContext(source, sandbox);
  const emit = (type, event = {}) => {
    for (const fn of listeners.get(type) ?? []) fn(event);
  };
  return { document, exposed, sent, invoked, syncCalls, localStorage, sessionStorage, overlay, pill, emit };
}

test('drop.cjs exposes minimal IPC bridges only on matching top frames and syncs fresh prefs once', async () => {
  const viewer = loadDrop('litescape-app://viewer/index.html', {
    local: { 'litweb.theme': 'light', 'litweb.lang': 'en' },
    prefs: { theme: 'dark', lang: 'ja' },
  });
  assert.deepEqual(Object.keys(viewer.exposed), ['litescape']);
  assert.equal('openWindow' in viewer.exposed.litescape, false);
  assert.deepEqual(viewer.syncCalls, ['farm-prefs']);
  assert.deepEqual(viewer.localStorage.dump(), { 'litweb.theme': 'dark', 'litweb.lang': 'ja' });
  assert.equal(viewer.sessionStorage.getItem('litescape.synced'), '1');
  viewer.exposed.litescape.setTheme('dark');
  viewer.exposed.litescape.setLang('ja');
  viewer.exposed.litescape.focus();
  assert.deepEqual(viewer.sent, [['farm-theme', 'dark'], ['farm-lang', 'ja'], ['farm-focus']]);

  // Reloading after a user language switch keeps the new localStorage value instead of re-syncing.
  const reloaded = loadDrop('litescape-app://viewer/index.html', {
    local: { 'litweb.theme': 'dark', 'litweb.lang': 'de' },
    session: { 'litescape.synced': '1' },
    prefs: { theme: 'light', lang: 'en' },
  });
  assert.deepEqual(reloaded.syncCalls, []);
  assert.deepEqual(reloaded.localStorage.dump(), { 'litweb.theme': 'dark', 'litweb.lang': 'de' });

  const home = loadDrop('file:///C:/Program%20Files/Litescape/waiting.html');
  assert.deepEqual(Object.keys(home.exposed), ['litescapeHome']);
  await home.exposed.litescapeHome.launcherIcons('/untrusted');
  await home.exposed.litescapeHome.schematics();
  await home.exposed.litescapeHome.openSchematicId('abc');
  assert.deepEqual(home.invoked, [['home-launcher-icons'], ['home-schematics'], ['open-schematic-id', 'abc']]);

  for (const [url, opts] of [
    ['http://127.0.0.1:8723/', {}],
    ['file:///app/settings.html', {}],
    ['litescape-app://other/index.html', {}],
    ['litescape-app://viewer/index.html', { isSubframe: true }],
    ['file:///app/waiting.html', { isSubframe: true }],
  ]) {
    assert.deepEqual(Object.keys(loadDrop(url, opts).exposed), [], url);
  }
});

test('drop.cjs shows a flicker-free highlight for trusted file drags and clears on leave, dragend, blur and drop', () => {
  const { document, overlay, pill, sent, emit } = loadDrop('file:///app/waiting.html');
  document.documentElement.dataset.dropLabel = 'Drop schematic files to open';
  const fileDrag = {
    isTrusted: true,
    relatedTarget: {},
    preventDefault() {},
    dataTransfer: { types: ['Files'], files: [{ path: '/tmp/cottage.litematic' }], dropEffect: '' },
  };
  const untrustedDrag = { ...fileDrag, isTrusted: false };
  const textDrag = {
    isTrusted: true,
    relatedTarget: {},
    preventDefault() {},
    dataTransfer: { types: ['text/plain'], files: [] },
  };

  emit('dragenter', textDrag);
  emit('dragenter', untrustedDrag);
  assert.equal(document.documentElement.dataset.dropActive, undefined);

  emit('dragenter', fileDrag);
  assert.equal(document.documentElement.dataset.dropActive, '1');
  assert.equal(overlay.style.display, 'grid');
  assert.equal(pill.textContent, 'Drop schematic files to open');
  assert.equal(pill.style.display, '');

  // Moving across nested elements keeps the highlight visible until leaving the window.
  emit('dragenter', fileDrag);
  emit('dragleave', fileDrag);
  assert.equal(document.documentElement.dataset.dropActive, '1');
  assert.equal(overlay.style.display, 'grid');

  // Leaving the window (relatedTarget === null) clears even if depth drifted above 1.
  emit('dragenter', fileDrag);
  emit('dragleave', { ...fileDrag, relatedTarget: null });
  assert.equal(document.documentElement.dataset.dropActive, undefined);
  assert.equal(overlay.style.display, 'none');

  // Without dropLabel (e.g. viewer windows), the overlay stays subtle without an English pill.
  delete document.documentElement.dataset.dropLabel;
  emit('dragover', fileDrag);
  assert.equal(fileDrag.dataTransfer.dropEffect, 'copy');
  assert.equal(overlay.style.display, 'grid');
  assert.equal(pill.style.display, 'none');

  emit('dragend');
  assert.equal(overlay.style.display, 'none');

  emit('dragenter', fileDrag);
  emit('blur');
  assert.equal(overlay.style.display, 'none');

  emit('dragenter', fileDrag);
  emit('drop', untrustedDrag);
  assert.equal(sent.length, 0);

  emit('dragenter', fileDrag);
  emit('drop', fileDrag);
  assert.equal(overlay.style.display, 'none');
  assert.deepEqual(
    sent.map(([channel, paths]) => [channel, [...paths]]),
    [['open-files', ['/tmp/cottage.litematic']]],
  );
});
