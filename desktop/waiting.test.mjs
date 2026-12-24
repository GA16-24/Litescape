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
