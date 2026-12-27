import assert from 'node:assert/strict';
import { test } from 'node:test';

test('missing dependencies point to the available installer action or manual repair', async (ctx) => {
  const mod = { version: '0.6.0+26.3' };
  const instances = [
    { name: 'Fresh' },
    { name: 'Older', installed: '0.5.0+26.3', update: true },
    { name: 'Current', installed: mod.version },
    { name: 'Newer', installed: '0.7.0+26.3', missing: ['malilib', 'litematica'] },
    { name: 'Complete', installed: mod.version, missing: [] },
    { name: 'Blocked', blocker: 'Not a Fabric instance' },
    { name: 'No bundle', mod: null },
  ].map((row) => ({ mod, missing: ['malilib'], ...row }));

  const rows = [];
  globalThis.document = {
    documentElement: {},
    addEventListener() {},
    querySelectorAll: () => [],
    getElementById: (id) =>
      id === 'list'
        ? { replaceChildren: (...items) => rows.push(...items) }
        : { dataset: {}, addEventListener() {}, setAttribute() {}, removeAttribute() {} },
    createElement: () => ({
      children: [],
      append(...items) {
        this.children.push(...items);
      },
    }),
  };
  globalThis.window = {
    addEventListener() {},
    litescape: {
      lang: () => 'en',
      instances: () => ({ mod, instances }),
      onUpdate() {},
      update: async () => ({ phase: 'current', current: '1.0.0' }),
    },
  };
  ctx.after(() => {
    delete globalThis.document;
    delete globalThis.window;
  });
  await import('./waiting.js');
  const rendered = rows.map(({ children: [info, ...buttons] }) => [
    info.children.find((child) => child.className === 'note warn')?.children[0],
    ...buttons.map((button) => button.children[0]),
  ]);
  assert.deepEqual(rendered, [
    ['Missing MaLiLib. “Install” downloads it from Modrinth.', 'Install'],
    ['Missing MaLiLib. “Install 0.6.0+26.3” downloads it from Modrinth.', 'Install 0.6.0+26.3', 'Remove'],
    ['Missing MaLiLib. “Add missing mods” downloads it from Modrinth.', 'Add missing mods', 'Remove'],
    ['Add MaLiLib and Litematica manually from Modrinth.', 'Remove'],
    [undefined, 'Remove'],
    ['Not a Fabric instance'],
    ['Add MaLiLib manually from Modrinth.'],
  ]);
});

function makeDom() {
  const makeNode = (tag = 'div') => ({
    tag,
    hidden: false,
    disabled: false,
    textContent: '',
    dataset: {},
    children: [],
    append(...items) {
      this.children.push(...items);
    },
    replaceChildren(...items) {
      this.children = [...items];
    },
    addEventListener() {},
    setAttribute() {},
    removeAttribute() {},
    scrollIntoView() {},
  });
  const byId = new Map();
  const get = (id) => {
    if (!byId.has(id)) byId.set(id, makeNode(id));
    return byId.get(id);
  };
  return {
    byId,
    get,
    document: {
      documentElement: { dataset: {} },
      addEventListener() {},
      querySelectorAll: () => [],
      getElementById: get,
      createElement: makeNode,
    },
  };
}

test('home screen renders recent and local schematics, expands lists and handles missing files', async (ctx) => {
  const dom = makeDom();
  globalThis.document = dom.document;
  const recent = Array.from({ length: 6 }, (_, i) => ({
    id: `r${i}`,
    name: `recent-${i}`,
    folder: 'Downloads',
    modified: Date.UTC(2026, 11, 20 - i),
  }));
  const local = [{ id: 'l1', name: 'iron_farm', folder: 'Survival', modified: Date.UTC(2026, 11, 25) }];
  const opened = [];
  let comparisons = 0;
  let payload = { recent, local, canCompare: true };
  globalThis.window = {
    addEventListener() {},
    litescape: {
      lang: () => 'en',
      instances: async () => ({ mod: { version: '0.6.2' }, instances: [] }),
      openSchematic: async () => {},
      compareSchematics: async () => comparisons++,
      openServer: () => {},
      openFarm: () => {},
      onUpdate() {},
      update: async () => ({ phase: 'current', current: '0.6.2' }),
    },
    litescapeHome: {
      schematics: async () => payload,
      openSchematicId: async (id) => {
        opened.push(id);
        return id === 'missing' ? { ok: false, missing: true } : { ok: true, id };
      },
    },
  };
  ctx.after(() => {
    delete globalThis.document;
    delete globalThis.window;
  });
  await import('./waiting.js?schematics-test');
  await new Promise((r) => setTimeout(r, 0));

  assert.equal(dom.document.documentElement.dataset.dropLabel, 'Drop schematic files to open');
  assert.equal(dom.get('schematics').hidden, false);
  assert.equal(dom.get('recent-group').hidden, false);
  assert.equal(dom.get('local-group').hidden, false);
  assert.equal(dom.get('recent-list').children.length, 5);
  assert.equal(dom.get('recent-more').hidden, false);
  assert.equal(dom.get('recent-more').textContent, 'Show all (6)');
  assert.equal(dom.get('local-list').children.length, 1);
  assert.equal(dom.get('local-more').hidden, true);

  assert.equal(dom.get('compare').hidden, false);
  const comparing = dom.get('compare').onclick();
  assert.equal(dom.get('compare').disabled, true);
  await comparing;
  assert.equal(dom.get('compare').disabled, false);
  assert.equal(comparisons, 1);
  assert.deepEqual(opened, []);
  dom.get('recent-more').onclick();
  assert.equal(dom.get('recent-list').children.length, 6);
  assert.equal(dom.get('recent-more').textContent, 'Show fewer');

  const firstButton = dom.get('recent-list').children[0].children[0];
  await firstButton.onclick();
  assert.deepEqual(opened, ['r0']);
  assert.equal(dom.get('schematics-error').textContent, '');

  // Missing last schematic keeps the section visible so the alert stays readable until cleared.
  payload = { recent: [{ id: 'missing', name: 'gone', folder: 'Downloads', modified: 0 }], local: [] };
  await dom.get('open').onclick();
  assert.equal(dom.get('local-group').hidden, true);
  assert.equal(dom.get('compare').hidden, true);
  payload = { recent: [], local: [] };
  await dom.get('recent-list').children[0].children[0].onclick();
  assert.equal(dom.get('schematics-error').textContent, 'That schematic file is gone.');
  assert.equal(dom.get('schematics').hidden, false);

  await dom.get('open').onclick();
  assert.equal(dom.get('schematics-error').textContent, '');
  assert.equal(dom.get('schematics').hidden, true);
});
