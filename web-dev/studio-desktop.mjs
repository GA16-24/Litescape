import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';
import fs from 'node:fs';
import { registerHooks } from 'node:module';
import os from 'node:os';
import path from 'node:path';
import { gzipSync } from 'node:zlib';
import { dialog, session, stub } from '../desktop/stub-electron.mjs';
import { fromBytes } from '../src/client/resources/web/sections.js';

registerHooks({
  resolve: (spec, ctx, next) =>
    spec === 'electron'
      ? { url: new URL('../desktop/stub-electron.mjs', import.meta.url).href, shortCircuit: true }
      : next(spec, ctx),
});
const { setupFarm } = await import('../desktop/farmwindow.js');

export async function studioDesktop(t, original, { states, tex, defaults }) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'studio-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  t.mock.timers.enable({ apis: ['setTimeout'] });
  t.mock.method(os, 'homedir', () => root);
  stub.userData = root;
  const blocks = path.join(root, '.litescape', 'blocks', '26.3');
  fs.mkdirSync(blocks, { recursive: true });
  // Desktop requires a catalog that includes block entity types before it allows saving.
  fs.writeFileSync(path.join(blocks, 'states.json.gz'), gzipSync(JSON.stringify({ states, tex, defaults })));
  fs.writeFileSync(path.join(blocks, 'key.txt'), 'test');
  const dir = path.join(root, 'schematics');
  fs.mkdirSync(dir);
  const file = path.join(dir, 'source.litematic');
  fs.writeFileSync(file, original);
  function saveAs(name) {
    const filePath = path.join(dir, name);
    dialog.showSaveDialog = async () => ({ filePath });
    return filePath;
  }
  let handle;
  t.mock.method(session, 'fromPartition', () => ({
    registerPreloadScript() {},
    protocol: {
      handle: (_, fn) => {
        handle = fn;
      },
    },
  }));
  setupFarm({ mod: { mc: '26.3' }, server: new EventEmitter(), instanceDirs: () => [root] });
  const request = (url, options) => handle(new Request(`litescape-app://viewer/${url}`, options));
  const api = async (url, options) => {
    const response = await request(url, options);
    const data = await response.json();
    assert.ok(response.ok, data.error);
    return data;
  };
  const sections = async (view) => {
    const response = await request(view.sections);
    assert.ok(response.ok);
    return fromBytes(view.size, await response.arrayBuffer());
  };
  const [{ id }] = (await api('api/state')).files;
  const source = await api(`api/view?id=${id}`);
  source.sec = await sections(source);
  return { file, saveAs, source, api, sections };
}
