import assert from 'node:assert/strict';
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import { scan } from './instances.js';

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

  const dom = makeDom();
  globalThis.document = dom.document;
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
  const rendered = dom
    .get('list')
    .children.map(({ children }) => [
      children.find((child) => child.className === 'note warn')?.children[0],
      ...(children.find((child) => child.className === 'actions')?.children.map((b) => b.children[0]) ?? []),
    ]);
  assert.deepEqual(rendered, [
    ['Missing MaLiLib. “Install” downloads it from Modrinth.', 'Install'],
    ['Missing MaLiLib. “Update to 0.6.0+26.3” downloads it from Modrinth.', 'Update to 0.6.0+26.3', 'Remove'],
    ['Missing MaLiLib. “Add missing mods” downloads it from Modrinth.', 'Add missing mods', 'Remove'],
    ['Add MaLiLib and Litematica manually from Modrinth.', 'Remove'],
    [undefined, 'Remove'],
    ['Not a Fabric instance'],
    ['Add MaLiLib manually from Modrinth.'],
  ]);
});

test('launcher icons enhance accessible labels and fall back to a neutral folder', async (ctx) => {
  const dom = makeDom();
  const sprite = await readFile(new URL('./instance-icons.svg', import.meta.url), 'utf8');
  const sources = [
    'Minecraft Launcher',
    'Prism Launcher',
    'MultiMC',
    'PolyMC',
    'Modrinth App',
    'CurseForge',
    'ATLauncher',
    'GDLauncher',
    'HMCL',
    'PCL2',
    'Folder',
    'Game folder',
    'Running game',
    'https://example.invalid/custom.svg',
  ];
  const lookup = Promise.withResolvers();
  const mod = { version: '0.6.3' };
  const instances = sources.map((launcher, index) => ({
    name: `Game ${index}`,
    launcher,
    loader: index === 0 ? 'Custom' : 'Fabric',
    mc: '26.3',
    mod,
    missing: [],
  }));
  globalThis.document = dom.document;
  globalThis.window = {
    addEventListener() {},
    litescapeHome: { launcherIcons: () => lookup.promise },
    litescape: {
      lang: () => 'en',
      instances: () => ({ mod, instances }),
      onUpdate() {},
      update: async () => ({ phase: 'current', current: mod.version }),
    },
  };
  ctx.after(() => {
    delete globalThis.document;
    delete globalThis.window;
  });
  await import('./waiting.js?icons');
  for (const [index, launcher] of sources.entries()) {
    const row = dom.get('list').children[index];
    const [game, loader, source] = row.querySelector('.meta').children;
    assert.deepEqual(game.children, ['Minecraft 26.3']);
    for (const [node, label, id] of [
      [loader, instances[index].loader, index === 0 ? 'loader' : 'fabric'],
      [source, launcher, launcher === 'Running game' ? 'running' : 'folder'],
    ]) {
      const [image, text] = node.children;
      assert.ok(sprite.includes(`id="${id}"`));
      assert.equal(image.src, `instance-icons.svg#${id}`);
      assert.equal(image.alt, '');
      assert.equal(text, label);
    }
    assert.equal(
      row.querySelector('.install').ariaLabel,
      `Install, Game ${index}, Minecraft 26.3, ${instances[index].loader}, ${launcher}`,
    );
  }
  const icon = (i) => dom.get('list').children[i].querySelector('.meta').children[2].children[0];
  const modrinth = icon(sources.indexOf('Modrinth App'));
  const prism = icon(sources.indexOf('Prism Launcher'));
  dom.get('list').children.splice(sources.indexOf('Prism Launcher'), 1);
  lookup.resolve({ 'Modrinth App': 'AQID', 'Prism Launcher': 'BAUG' });
  await new Promise((resolve) => setImmediate(resolve));
  assert.equal(modrinth.src, 'data:image/png;base64,AQID');
  assert.equal(prism.src, 'instance-icons.svg#folder'); // detached before lookup finished
  modrinth.onerror();
  assert.equal(modrinth.src, 'instance-icons.svg#folder');
});

test('only a configured MultiMC instance gets its name and icon alongside library copies', async (ctx) => {
  const root = await mkdtemp(path.join(os.tmpdir(), 'home-packs-'));
  ctx.after(() => rm(root, { recursive: true, force: true }));
  const library = path.join(root, 'Copies');
  const configured = path.join(root, 'Managed', 'Skyline');
  await writeFile(path.join(root, 'multimc.cfg'), 'InstanceDir=Managed\n');
  for (const dir of [configured, path.join(library, 'Prism', 'Skyline'), path.join(library, 'PolyMC', 'Skyline')]) {
    await mkdir(path.join(dir, '.minecraft'), { recursive: true });
    await writeFile(
      path.join(dir, 'mmc-pack.json'),
      JSON.stringify({
        components: [{ uid: 'net.minecraft', version: '26.3' }, { uid: 'net.fabricmc.fabric-loader' }],
      }),
    );
  }
  const mod = { version: '0.6.3+26.3', mc: '26.3' };
  const instances = scan({ multimc: [root], library: [library] }, [], [mod]);
  assert.deepEqual(
    instances.map((i) => i.launcher),
    ['MultiMC', 'MultiMC', 'MultiMC'],
  );
  assert.equal(instances[0].dir, path.join(configured, '.minecraft'));
  const dom = makeDom();
  const lookups = [Promise.withResolvers(), Promise.withResolvers()];
  const installs = [];
  let request = 0;
  globalThis.document = dom.document;
  globalThis.window = {
    addEventListener() {},
    litescapeHome: { launcherIcons: () => lookups[request++]?.promise ?? Promise.resolve({}) },
    litescape: {
      lang: () => 'en',
      instances: () => ({ mod, instances }),
      searchLibrary: () => ({ mod, instances: instances.toReversed(), searched: true }),
      install(key) {
        installs.push(key);
        return { mod, instances };
      },
      onUpdate() {},
      update: async () => ({ phase: 'current', current: mod.version }),
    },
  };
  ctx.after(() => {
    delete globalThis.document;
    delete globalThis.window;
  });
  await import('./waiting.js?copied-packs');
  function checkLabels(order) {
    for (const [index, instance] of order.entries()) {
      const row = dom.get('list').children[index];
      const managed = instance.dir === path.join(configured, '.minecraft');
      const source = managed ? 'MultiMC' : 'Game folder';
      const libraryName = path.basename(path.resolve(instance.dir, '../..'));
      const title = managed ? 'Skyline' : `Skyline — ${libraryName}/Skyline/.minecraft`;
      assert.equal(row.querySelector('.name').children[0], title);
      assert.equal(row.querySelector('.meta').children.at(-1).children[1], source);
      assert.equal(row.querySelector('.install').ariaLabel, `Install, ${title}, Minecraft 26.3, Fabric, ${source}`);
    }
  }
  checkLabels(instances);
  const icons = () => dom.get('list').children.map((row) => row.querySelector('.meta').children.at(-1).children[0]);
  const folder = 'instance-icons.svg#folder';
  const old = icons();
  await dom.get('search').onclick();
  lookups[1].resolve({ MultiMC: 'AQID' });
  await new Promise((resolve) => setImmediate(resolve));
  lookups[0].resolve({ MultiMC: 'BAUG' });
  await new Promise((resolve) => setImmediate(resolve));
  checkLabels(instances.toReversed());
  assert.deepEqual(
    old.map((image) => image.src),
    [folder, folder, folder],
  );
  assert.deepEqual(
    icons().map((image) => image.src),
    [folder, folder, 'data:image/png;base64,AQID'],
  );
  await dom.get('list').children[0].querySelector('.install').onclick();
  assert.deepEqual(installs, [instances.at(-1).key]);
  checkLabels(instances);
  assert.deepEqual(
    icons().map((image) => image.src),
    [folder, folder, folder],
  );
});

test('duplicate profiles stay distinct across refresh and confirm the actual removal target', async (ctx) => {
  const dom = makeDom();
  globalThis.document = dom.document;
  const mod = { version: '0.6.3+26.3' };
  const base = {
    name: 'Survival',
    mc: '26.3',
    loader: 'Fabric',
    launcher: 'Prism Launcher',
    mod,
    installed: mod.version,
    missing: [],
  };
  let instances = [
    { dir: '/library/East/game', key: 'east' },
    { dir: '/library/West/game', key: 'west' },
    { dir: '/library/Other', key: 'other', mc: '1.21.11' },
    { dir: 'D:\\Games\\Shared', profileId: 'Builder', shared: true, key: 'a' },
    { dir: 'D:\\Games\\Shared', profileId: 'Explorer', shared: true, key: 'b' },
    { dir: '/unsafe', name: 'Unsafe', blocker: 'Unsafe', unsafe: true },
    { dir: '/locked', name: 'Locked', blocker: 'Blocked', shared: true },
  ].map((row) => ({ ...base, ...row }));
  let refresh;
  const removed = [];
  const prompts = [];
  globalThis.window = {
    addEventListener(event, callback) {
      if (event === 'focus') refresh = callback;
    },
    confirm(message) {
      prompts.push(message);
      return prompts.length > 1;
    },
    litescape: {
      lang: () => 'en',
      instances: () => ({ mod, instances }),
      uninstall(key) {
        removed.push(key);
        return { mod, instances };
      },
      onUpdate() {},
      update: async () => ({ phase: 'current', current: '1.0.0' }),
    },
  };
  ctx.after(() => {
    delete globalThis.document;
    delete globalThis.window;
  });
  await import('./waiting.js?duplicates');
  const list = dom.get('list');
  const remove = (index) => list.children[index].querySelector('.uninstall');
  assert.match(remove(0).ariaLabel, /East\/game/);
  assert.match(remove(1).ariaLabel, /West\/game/);
  assert.equal(remove(2).ariaLabel, 'Remove, Survival, Minecraft 1.21.11, Fabric, Prism Launcher');
  assert.match(remove(3).ariaLabel, /Builder/);
  assert.match(remove(4).ariaLabel, /Explorer/);
  assert.equal(remove(5), undefined);
  assert.equal(remove(6), undefined);
  const details = list.children[0].querySelector('details');
  assert.equal(details.open, false);
  assert.equal(details.children[1].children[0], '/library/East/game');
  details.open = true;
  remove(3).onclick();
  assert.match(prompts[0], /Remove all copies.*Builder/);
  assert.match(prompts[0], /share a mods folder/);
  assert.deepEqual(removed, []);
  remove(0).focus();
  instances = instances.toReversed();
  refresh();
  await new Promise((resolve) => setImmediate(resolve));
  assert.equal(dom.document.activeElement, remove(6));
  assert.equal(list.children[6].querySelector('details').open, true);
  assert.equal(list.children[5].querySelector('details').open, false);
  await remove(6).onclick();
  assert.match(prompts[1], /library\/East\/game/);
  assert.deepEqual(removed, ['east']);
  instances = instances.map((i) => (i.key === 'east' ? { ...i, key: 'east-removed', installed: null } : i));
  refresh();
  await new Promise((resolve) => setImmediate(resolve));
  assert.equal(remove(6), undefined);
  assert.equal(dom.document.activeElement, list.children[6].querySelector('summary'));
});

function makeDom() {
  const makeNode = (tag = 'div') => ({
    tag,
    tagName: tag.toUpperCase(),
    get isConnected() {
      return [...byId.values()].some((root) => root.contains(this));
    },
    querySelector(selector) {
      return this.children
        .filter((child) => child.tag)
        .map((child) =>
          child.tag === selector || `.${child.className}` === selector ? child : child.querySelector(selector),
        )
        .find(Boolean);
    },
    contains(target) {
      return this === target || this.children.some((child) => child.contains?.(target));
    },
    focus() {
      globalThis.document.activeElement = this;
    },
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
