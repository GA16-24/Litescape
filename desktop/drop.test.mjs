import assert from 'node:assert/strict';
import fs from 'node:fs';
import { test } from 'node:test';
import vm from 'node:vm';

const source = fs.readFileSync(new URL('./drop.cjs', import.meta.url), 'utf8');

function loadDrop(url) {
  const listeners = new Map();
  const exposed = {};
  const sent = [];
  const invoked = [];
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
  vm.runInNewContext(source, sandbox);
  const emit = (type, event = {}) => {
    for (const fn of listeners.get(type) ?? []) fn(event);
  };
  return { document, exposed, sent, invoked, overlay, pill, emit };
}

test('drop.cjs exposes minimal IPC bridges only on matching origins', async () => {
  const viewer = loadDrop('litescape-app://viewer/index.html');
  assert.deepEqual(Object.keys(viewer.exposed), ['litescape']);
  assert.equal('openWindow' in viewer.exposed.litescape, false);
  viewer.exposed.litescape.setTheme('dark');
  viewer.exposed.litescape.setLang('ja');
  viewer.exposed.litescape.focus();
  assert.deepEqual(viewer.sent, [['farm-theme', 'dark'], ['farm-lang', 'ja'], ['farm-focus']]);

  const home = loadDrop('file:///app/waiting.html');
  assert.deepEqual(Object.keys(home.exposed), ['litescapeHome']);
  await home.exposed.litescapeHome.schematics();
  await home.exposed.litescapeHome.openSchematicId('abc');
  assert.deepEqual(home.invoked, [['home-schematics'], ['open-schematic-id', 'abc']]);

  const live = loadDrop('http://127.0.0.1:8723/');
  assert.deepEqual(Object.keys(live.exposed), []);
});

test('drop.cjs shows a flicker-free highlight for file drags and clears it on leave, blur and drop', () => {
  const { document, overlay, pill, sent, emit } = loadDrop('file:///app/waiting.html');
  document.documentElement.dataset.dropLabel = 'Drop schematic files to open';
  const fileDrag = {
    isTrusted: true,
    preventDefault() {},
    dataTransfer: { types: ['Files'], files: [{ path: '/tmp/cottage.litematic' }], dropEffect: '' },
  };
  const textDrag = {
    isTrusted: true,
    preventDefault() {},
    dataTransfer: { types: ['text/plain'], files: [] },
  };

  emit('dragenter', textDrag);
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

  emit('dragleave', fileDrag);
  assert.equal(document.documentElement.dataset.dropActive, undefined);
  assert.equal(overlay.style.display, 'none');

  // Without dropLabel (e.g. viewer windows), the overlay stays subtle without an English pill.
  delete document.documentElement.dataset.dropLabel;
  emit('dragover', fileDrag);
  assert.equal(fileDrag.dataTransfer.dropEffect, 'copy');
  assert.equal(overlay.style.display, 'grid');
  assert.equal(pill.style.display, 'none');

  emit('blur');
  assert.equal(overlay.style.display, 'none');

  emit('dragenter', fileDrag);
  emit('drop', fileDrag);
  assert.equal(overlay.style.display, 'none');
  assert.deepEqual(
    sent.map(([channel, paths]) => [channel, [...paths]]),
    [['open-files', ['/tmp/cottage.litematic']]],
  );
});
