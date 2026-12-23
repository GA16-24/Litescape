import assert from 'node:assert/strict';
import { hash } from 'node:crypto';
import { EventEmitter } from 'node:events';
import fs from 'node:fs';
import { registerHooks } from 'node:module';
import os from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import zlib from 'node:zlib';
import { readSchematic, stateKey } from './litematic.js';
import { dialog, session, stub } from './stub-electron.mjs';

registerHooks({
  resolve: (spec, ctx, next) =>
    spec === 'electron'
      ? { url: new URL('./stub-electron.mjs', import.meta.url).href, shortCircuit: true }
      : next(spec, ctx),
});
const { setupFarm } = await import('./farmwindow.js');
const cottage = fs.readFileSync(new URL('../src/gametest/resources/litescape/cottage.litematic', import.meta.url));

async function fixture(context, name = 'original.litematic') {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'litescape-copy-'));
  context.after(() => fs.rmSync(root, { recursive: true, force: true }));
  context.mock.timers.enable({ apis: ['setTimeout'] });
  context.mock.method(os, 'homedir', () => root);
  const blocks = path.join(root, '.litescape', 'blocks', '26.3');
  fs.mkdirSync(blocks, { recursive: true });
  const states = { 'minecraft:spruce_planks': {}, 'minecraft:chest': { be: 'minecraft:chest' } };
  fs.writeFileSync(path.join(blocks, 'states.json.gz'), zlib.gzipSync(JSON.stringify({ states })));
  fs.writeFileSync(path.join(blocks, 'key.txt'), 'test');
  stub.userData = root;
  const dir = path.join(root, 'schematics');
  fs.mkdirSync(dir);
  const source = path.join(dir, name);
  fs.writeFileSync(source, cottage);
  fs.utimesSync(source, 1, 1);
  const dest = path.join(dir, 'copy.litematic');
  let handle;
  session.fromPartition = () => ({
    registerPreloadScript() {},
    protocol: {
      handle(_scheme, handler) {
        handle = handler;
      },
    },
  });
  setupFarm({ mod: { mc: '26.3' }, server: new EventEmitter(), serverDir: () => root, instanceDirs: () => [root] });
  const api = (route, options) => handle(new Request(`litescape-app://viewer/api/${route}`, options));
  const { files } = await (await api('state')).json();
  const [{ id, modified }] = files;
  const oak = readSchematic(source).palette.findIndex((block) => stateKey(block) === 'minecraft:oak_planks');
  const body = JSON.stringify({ states: [[oak, 'minecraft:spruce_planks', '']], revision: hash('sha256', cottage) });
  const save = async (...choices) => {
    const prompts = [];
    dialog.showSaveDialog = async (_window, options) => {
      prompts.push(options.defaultPath);
      assert.ok(options.properties.includes('showOverwriteConfirmation'));
      const filePath = choices.shift();
      return { canceled: !filePath, filePath };
    };
    const response = await api(`file/save?id=${id}&modified=${modified}`, { method: 'POST', body });
    assert.deepEqual(fs.readFileSync(source), cottage);
    return { status: response.status, result: await response.json(), prompts };
  };
  return { source, dest, bare: path.join(dir, 'copy'), dir, save, api, id, modified };
}

test('Save a copy uses the file extension even when the display name ends in .schem', async (context) => {
  const { api, id } = await fixture(context, 'cottage.schem.litematic');
  const view = await (await api(`view?id=${id}`)).json();
  assert.equal(view.canSaveReplacements, true);
});

test('Farm Test checks the displayed version against disk even while the file list is cached', async (context) => {
  const { source, api, id, modified } = await fixture(context);
  const run = () =>
    api(`farm?id=${id}&modified=${modified}&revision=${hash('sha256', cottage)}&ticks=12000`, { method: 'POST' });
  assert.deepEqual(await (await run()).json(), { error: 'Agree to the Minecraft EULA first' });
  fs.utimesSync(source, 2, 2);
  const stale = await run();
  assert.equal(stale.status, 409);
  assert.deepEqual(await stale.json(), { error: 'This file changed since you opened it' });
});

test('Farm Test refuses a different schematic even when its timestamp is preserved', async (context) => {
  const { source, dest, api, id, save } = await fixture(context);
  const view = await (await api(`view?id=${id}`)).json();
  assert.equal(view.revision, hash('sha256', cottage));
  assert.equal((await api(view.sections.slice(4))).status, 200);
  assert.equal((await save(dest)).status, 200);
  fs.copyFileSync(dest, source);
  fs.utimesSync(source, 1, 1);
  const run = await api(`farm?id=${id}&modified=${view.modified}&revision=${view.revision}&ticks=12000`, {
    method: 'POST',
  });
  assert.equal(run.status, 409);
  assert.deepEqual(await run.json(), { error: 'This file changed since you opened it' });
});

test('Save as refuses the original and its other names', async (context) => {
  const { source, dest, bare, save } = await fixture(context);
  fs.linkSync(source, dest);
  for (const name of [source, dest, bare]) {
    assert.equal((await save(name)).status, 409);
    assert.equal(fs.statSync(dest).ino, fs.statSync(source).ino);
  }
  if (process.platform !== 'win32') {
    fs.symlinkSync(dest, `${dest}.litematic`);
    assert.equal((await save(`${dest}.litematic`)).status, 409);
  }
});

test('Save as opens the complete copy and only replaces the exact name confirmed', async (context) => {
  const { dest, bare, save } = await fixture(context);
  const created = await save(bare);
  assert.ok(created.result.id);
  assert.ok(readSchematic(dest).palette.some((block) => stateKey(block) === 'minecraft:spruce_planks'));
  fs.writeFileSync(dest, 'keep');
  const canceled = await save(bare, null);
  assert.equal(canceled.prompts[1], dest);
  assert.deepEqual(canceled.result, {});
  assert.equal(fs.readFileSync(dest, 'utf8'), 'keep');
  const replaced = await save(bare, dest);
  assert.equal(replaced.result.id, created.result.id);
  assert.ok(readSchematic(dest).palette.some((block) => stateKey(block) === 'minecraft:spruce_planks'));
});

test('a partial write leaves the existing copy intact and no temporary files', async (context) => {
  const { dest, dir, save } = await fixture(context);
  fs.writeFileSync(dest, 'keep');
  const write = fs.writeFileSync;
  const partial = context.mock.method(fs, 'writeFileSync', (file, data, options) => {
    write(file, data.subarray(0, 10), options);
    throw new Error('Disk full');
  });
  assert.equal((await save(dest)).status, 500);
  assert.equal(partial.mock.callCount(), 1);
  assert.equal(fs.readFileSync(dest, 'utf8'), 'keep');
  assert.deepEqual(fs.readdirSync(dir).sort(), ['copy.litematic', 'original.litematic']);
});

test('a failed rename leaves the previous copy in place', async (context) => {
  const { dest, dir, save } = await fixture(context);
  fs.writeFileSync(dest, 'keep');
  const rename = context.mock.method(fs, 'renameSync', () => {
    throw new Error('File busy');
  });
  assert.equal((await save(dest)).status, 500);
  assert.equal(rename.mock.callCount(), 1);
  assert.equal(fs.readFileSync(dest, 'utf8'), 'keep');
  assert.deepEqual(fs.readdirSync(dir).sort(), ['copy.litematic', 'original.litematic']);
});

test('a file that appears while the copy is written is not replaced', async (context) => {
  const { dest, dir, save } = await fixture(context);
  const write = fs.writeFileSync;
  context.mock.method(fs, 'writeFileSync', (...args) => {
    write(...args);
    write(dest, 'keep', { flag: 'wx' });
  });
  assert.equal((await save(dest)).status, 500);
  assert.equal(fs.readFileSync(dest, 'utf8'), 'keep');
  assert.deepEqual(fs.readdirSync(dir).sort(), ['copy.litematic', 'original.litematic']);
});
