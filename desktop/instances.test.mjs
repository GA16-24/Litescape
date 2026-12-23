// Run with: node --test desktop/instances.test.mjs
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { test } from 'node:test';
import timers from 'node:timers/promises';
import zlib from 'node:zlib';
import {
  bundledMods,
  createInstance,
  defaultRoots,
  get,
  install,
  installDeps,
  installInstance,
  mcMatches,
  scan,
  shouldUpdate,
  uninstall,
} from './instances.js';

// A minimal deflated zip; the reader ignores CRCs.
function jar(file, modJson) {
  const name = Buffer.from('fabric.mod.json');
  const data = zlib.deflateRawSync(JSON.stringify(modJson));
  const local = Buffer.alloc(30);
  local.writeUInt32LE(0x04034b50, 0);
  local.writeUInt16LE(8, 8);
  local.writeUInt32LE(data.length, 18);
  local.writeUInt16LE(name.length, 26);
  const central = Buffer.alloc(46);
  central.writeUInt32LE(0x02014b50, 0);
  central.writeUInt16LE(8, 10);
  central.writeUInt32LE(data.length, 20);
  central.writeUInt16LE(name.length, 28);
  const cdSize = central.length + name.length;
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0);
  end.writeUInt32LE(cdSize, 12);
  end.writeUInt32LE(local.length + name.length + data.length, 16);
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, Buffer.concat([local, name, data, central, name, end]));
}

function write(file, content) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, typeof content === 'string' ? content : JSON.stringify(content));
}

test('mcMatches', () => {
  assert.ok(mcMatches('26.3', '~26.3'));
  assert.ok(mcMatches('26.3.1', '~26.3'));
  assert.ok(!mcMatches('26.30', '~26.3'));
  assert.ok(!mcMatches('26.4', '~26.3'));
  assert.ok(!mcMatches('1.21.11', '~26.3'));
  assert.ok(mcMatches('1.21.11', undefined));
  for (const v of ['1.21.6', '1.21.7', '1.21.8']) assert.ok(mcMatches(v, '>=1.21.6 <=1.21.8'), v);
  for (const v of ['1.21.5', '1.21.9', '1.21.10', '26.1']) assert.ok(!mcMatches(v, '>=1.21.6 <=1.21.8'), v);
  assert.ok(mcMatches('1.21.4', '1.21.4'));
  assert.ok(!mcMatches('1.21.40', '1.21.4'));
  assert.ok(!mcMatches('25w45a', '~26.3'));
});

test('shouldUpdate never downgrades and replaces a jar for another Minecraft line', () => {
  assert.ok(shouldUpdate('0.2.0', '0.3.0+26.3'));
  assert.ok(shouldUpdate('0.3.0', '0.3.0+26.3'));
  assert.ok(shouldUpdate('0.3.0+1.21.9', '0.3.0+1.21.6'));
  assert.ok(!shouldUpdate('0.3.0+26.3', '0.3.0+26.3'));
  assert.ok(!shouldUpdate('0.4.0+26.3', '0.3.0+26.3'));
  assert.ok(!shouldUpdate(null, '0.3.0+26.3'));
});

test('an install request for a newer instance cannot download dependencies or downgrade it', async (ctx) => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'litescape-newer-'));
  ctx.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const dir = path.join(root, 'Newer');
  const current = path.join(dir, 'mods', 'newer.jar');
  const bundle = path.join(root, 'bundled');
  write(path.join(dir, 'minecraftinstance.json'), { gameVersion: '26.3', baseModLoader: { name: 'fabric' } });
  jar(current, { id: 'litweb', version: '0.7.0+26.3' });
  const before = fs.readFileSync(current);
  jar(path.join(bundle, 'lit.jar'), { id: 'litweb', version: '0.6.0+26.3', depends: { minecraft: '26.3' } });
  const lookup = () => scan({ curseforge: [root] }, [], bundledMods(bundle))[0];
  const request = ctx.mock.method(globalThis, 'fetch', () => assert.fail('Unexpected download'));
  const row = lookup();
  assert.equal(row.blocker, null);
  assert.equal(row.update, false);
  assert.deepEqual(row.missing, ['fabric-api', 'malilib', 'litematica']);
  await assert.rejects(installInstance(row, lookup), /instance changed/);
  assert.equal(request.mock.callCount(), 0);
  assert.deepEqual(fs.readFileSync(current), before);

  const other = path.join(dir, 'mods', 'other.jar');
  for (const [first, second] of [
    [current, other],
    [other, current],
  ]) {
    jar(first, { id: 'litweb', version: row.mod.version });
    jar(second, { id: 'litweb', version: row.installed });
    const duplicate = lookup();
    assert.equal(duplicate.installed, '0.7.0+26.3');
    assert.equal(duplicate.update, false);
    await assert.rejects(installInstance(duplicate, lookup), /instance changed/);
    assert.throws(() => install(dir, row.mod), /instance changed/);
    assert.deepEqual(fs.readFileSync(second), before);
    assert.ok(fs.existsSync(first));
  }
  assert.equal(request.mock.callCount(), 0);
});

test('a newer copy appearing during dependency repair invalidates the request', async (ctx) => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'litescape-repair-'));
  ctx.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const dir = path.join(root, 'Current');
  const mods = path.join(dir, 'mods');
  const bundle = path.join(root, 'bundled');
  write(path.join(dir, 'minecraftinstance.json'), { gameVersion: '26.3', baseModLoader: { name: 'fabric' } });
  const mod = { id: 'litweb', version: '0.6.0+26.3', depends: { minecraft: '26.3' } };
  jar(path.join(bundle, 'lit.jar'), mod);
  jar(path.join(mods, 'current.jar'), mod);
  const lookup = () => scan({ curseforge: [root] }, [], bundledMods(bundle))[0];
  const row = lookup();
  const file = {
    filename: 'api.jar',
    url: 'https://cdn.modrinth.com/api.jar',
    hashes: { sha512: crypto.createHash('sha512').update('download').digest('hex') },
  };
  ctx.mock.method(globalThis, 'fetch', async (url) => {
    if (url !== file.url) return Response.json([{ files: [file] }]);
    jar(path.join(mods, 'newer.jar'), { id: 'litweb', version: '0.7.0+26.3' });
    return new Response('download');
  });
  await assert.rejects(installInstance(row, lookup), /instance changed/);
  assert.notEqual(lookup().key, row.key);
  assert.deepEqual(fs.readdirSync(mods).sort(), ['current.jar', 'newer.jar']);
});

test('Modrinth uses the applied content set in the active library and refreshes without updating jars', (ctx) => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'litescape-mr-'));
  ctx.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const custom = path.join(root, 'Custom library');
  const first = path.join(custom, 'profiles', 'Pack');
  const second = path.join(custom, 'profiles', 'Pack (1)');
  const alias = path.join(root, 'saved alias');
  const old = path.join(first, 'mods', 'previous.jar');
  jar(old, { id: 'litweb', version: '0.1.0+1.21.11' });
  const before = fs.readFileSync(old);
  fs.symlinkSync(first, alias, 'junction');
  jar(path.join(first, 'mods', 'api.jar'), { id: 'fabric-api', version: '1+1.21.11' });
  jar(path.join(root, 'profiles', 'Stale', 'mods', 'api.jar'), { id: 'fabric-api', version: '1+26.3' });
  const bundled = path.join(root, 'bundled');
  for (const mc of ['1.21.11', '26.3']) {
    jar(path.join(bundled, `new-${mc}.jar`), { id: 'litweb', version: `0.6.0+${mc}`, depends: { minecraft: mc } });
  }
  const db = new DatabaseSync(path.join(root, 'app.db'));
  ctx.after(() => db.close());
  db.exec(`CREATE TABLE settings (custom_dir TEXT);
    CREATE TABLE instances (id TEXT, path TEXT, name TEXT, applied_content_set_id TEXT);
    CREATE TABLE instance_content_sets (id TEXT, instance_id TEXT, game_version TEXT, loader TEXT);
    INSERT INTO instances VALUES ('a', 'Pack', 'Display', '1'), ('b', 'Pack (1)', 'Display', '2'),
      ('c', 'Deleted', 'Deleted', '3'), ('d', '../outside', 'Unsafe', '4');
    INSERT INTO instance_content_sets VALUES ('1','a','1.21.11','fabric'), ('other','a','1.20.1','forge'),
      ('2','b','26.3','fabric'), ('3','c','26.3','fabric'), ('4','d','26.3','fabric')`);
  db.prepare('INSERT INTO settings VALUES (?)').run(custom);
  const refresh = () => scan({ modrinth: [root] }, [first, alias], bundledMods(bundled));
  db.exec('BEGIN EXCLUSIVE');
  const saved = refresh().filter((i) => i.launcher === 'Folder');
  assert.deepEqual(
    saved.map((i) => i.installed),
    ['0.1.0+1.21.11'],
  );
  db.exec('ROLLBACK');
  const [initial] = refresh();
  assert.equal(initial.installed, '0.1.0+1.21.11');
  assert.equal(initial.mod.version, '0.6.0+1.21.11');
  assert.equal(initial.blocker, null);
  fs.mkdirSync(second);
  assert.deepEqual(
    refresh().map((i) => [i.name, i.launcher, i.mc, i.dir]),
    [
      ['Display', 'Modrinth App', '1.21.11', first],
      ['Display', 'Modrinth App', '26.3', second],
    ],
  );
  db.exec('BEGIN EXCLUSIVE');
  assert.deepEqual(
    refresh().map((i) => [i.launcher, i.dir, i.installed]),
    [['Modrinth App', first, initial.installed]],
  );
  db.exec('ROLLBACK');
  assert.deepEqual(fs.readFileSync(old), before);
  assert.deepEqual(fs.readdirSync(path.dirname(old)).sort(), ['api.jar', 'previous.jar']);
  install(initial.dir, initial.mod);
  assert.equal(refresh()[0].installed, initial.mod.version);
  assert.ok(!fs.existsSync(old));
});

for (const locked of [false, true]) {
  test(`refresh protects Modrinth jars through ${locked ? 'a launcher during a cold lock' : 'a shared mods folder'}`, (ctx) => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), 'litescape-mr-'));
    ctx.after(() => fs.rmSync(root, { recursive: true, force: true }));
    const custom = path.join(root, 'Custom');
    const profile = path.join(custom, 'profiles', 'Pack');
    const previous = path.join(profile, 'mods', 'old.jar');
    const other = path.join(root, 'Other launcher', locked ? 'instances' : 'profiles', 'Independent');
    const shared = path.join(root, 'Shared');
    const bundled = path.join(root, 'bundled');
    jar(previous, { id: 'litweb', version: '0.1.0' });
    const before = fs.readFileSync(previous);
    jar(path.join(profile, 'mods', 'api.jar'), { id: 'fabric-api', version: '1+26.3' });
    jar(path.join(other, 'mods', 'old.jar'), { id: 'litweb', version: '0.1.0' });
    jar(path.join(bundled, 'new.jar'), { id: 'litweb', version: '0.6.0', depends: { minecraft: '26.3' } });
    fs.mkdirSync(shared);
    fs.symlinkSync(path.join(profile, 'mods'), path.join(shared, 'mods'), 'junction');
    const db = new DatabaseSync(path.join(root, 'app.db'));
    ctx.after(() => db.close());
    db.exec(`CREATE TABLE settings (custom_dir TEXT);
      CREATE TABLE instances (id TEXT, path TEXT, name TEXT, applied_content_set_id TEXT);
      CREATE TABLE instance_content_sets (id TEXT, instance_id TEXT, game_version TEXT, loader TEXT);
      INSERT INTO instances VALUES ('a', 'Pack', 'Display', '1');
      INSERT INTO instance_content_sets VALUES ('1','a','26.3','fabric')`);
    db.prepare('INSERT INTO settings VALUES (?)').run(custom);
    if (locked) db.exec('BEGIN EXCLUSIVE');
    const lastVersionId = 'fabric-loader-0.20.1-26.3';
    write(path.join(root, 'launcher_profiles.json'), {
      profiles: {
        other: { name: 'Other', gameDir: other, lastVersionId },
        ...(locked && { pack: { name: 'Pack', gameDir: profile, lastVersionId } }),
      },
    });
    const refresh = () => scan({ vanilla: [root], modrinth: [root] }, locked ? [] : [shared], bundledMods(bundled));
    if (locked) {
      assert.ok(refresh().every((i) => i.installed === '0.1.0'));
      db.exec('ROLLBACK');
    }
    const rows = refresh();
    assert.equal(rows.find((i) => i.dir === other).installed, '0.1.0');
    assert.ok(!fs.existsSync(path.join(other, 'mods', 'new.jar')));
    assert.deepEqual(fs.readFileSync(previous), before);
    assert.deepEqual(
      rows.filter((i) => i.dir !== other).map((i) => i.installed),
      locked ? ['0.1.0', '0.1.0'] : ['0.1.0', null],
    );
    assert.ok(rows.filter((i) => i.dir !== other).every((i) => i.shared));
    if (!locked) assert.ok(rows.find((i) => i.name === 'Shared').unsafe);
    const storage = path.join(root, 'Storage');
    fs.renameSync(profile, storage);
    fs.symlinkSync(storage, profile, 'junction');
    for (const saved of [[profile], [storage], [profile, storage]]) {
      const linked = scan({ modrinth: [root] }, saved, bundledMods(bundled));
      assert.deepEqual(
        linked.map((i) => [i.launcher, i.installed]),
        [['Folder', saved.includes(storage) ? '0.1.0' : null]],
      );
      assert.equal(linked[0].unsafe, !saved.includes(storage));
      assert.ok(linked[0].shared);
    }
    assert.deepEqual(fs.readFileSync(path.join(storage, 'mods', 'old.jar')), before);
  });
}

test('refresh leaves linked and independent folders unchanged before and after permission recovery', (ctx) => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'litescape-mr-'));
  ctx.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const profile = path.join(root, 'profiles', 'Pack');
  const storage = path.join(root, 'Storage');
  const other = path.join(root, 'Other');
  const bundled = path.join(root, 'bundled');
  for (const dir of [storage, other]) {
    jar(path.join(dir, 'mods', 'old.jar'), { id: 'litweb', version: '0.1.0' });
    jar(path.join(dir, 'mods', 'api.jar'), { id: 'fabric-api', version: '1+26.3' });
  }
  const old = path.join(storage, 'mods', 'old.jar');
  const before = fs.readFileSync(old);
  jar(path.join(bundled, 'new.jar'), { id: 'litweb', version: '0.6.0', depends: { minecraft: '26.3' } });
  fs.mkdirSync(path.dirname(profile));
  fs.symlinkSync(storage, profile, 'junction');
  const db = new DatabaseSync(path.join(root, 'app.db'));
  db.exec(`CREATE TABLE profiles (path TEXT, name TEXT, game_version TEXT, mod_loader TEXT);
    INSERT INTO profiles VALUES ('Pack','Display','26.3','fabric')`);
  db.close();
  const refresh = () => scan({ modrinth: [root] }, [storage, other], bundledMods(bundled)).map((i) => i.installed);
  const resolve = fs.realpathSync.native;
  const denied = ctx.mock.method(fs.realpathSync, 'native', (file) => {
    if (file === path.join(profile, 'mods')) throw Object.assign(new Error('Access denied'), { code: 'EACCES' });
    return resolve(file);
  });
  assert.deepEqual(refresh(), ['0.1.0', '0.1.0']);
  denied.mock.restore();
  assert.deepEqual(refresh(), ['0.1.0', '0.1.0']);
  assert.deepEqual(fs.readFileSync(old), before);
});

test('a cold lock protects a saved logical profiles path before alias deduplication and launcher inference', (ctx) => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'litescape-mr-'));
  ctx.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const library = path.join(root, 'GameLibrary');
  const custom = path.join(root, 'Custom');
  const profile = path.join(custom, 'profiles', 'Pack');
  const folder = path.join(library, 'Pack');
  const bundled = path.join(root, 'bundled');
  const previous = path.join(folder, 'mods', 'old.jar');
  jar(previous, { id: 'litweb', version: '0.1.0' });
  jar(path.join(folder, 'mods', 'api.jar'), { id: 'fabric-api', version: '1+26.3' });
  jar(path.join(bundled, 'new.jar'), { id: 'litweb', version: '0.6.0', depends: { minecraft: '26.3' } });
  fs.mkdirSync(custom);
  fs.symlinkSync(library, path.join(custom, 'profiles'), 'junction');
  const db = new DatabaseSync(path.join(root, 'app.db'));
  ctx.after(() => db.close());
  db.exec(
    'CREATE TABLE settings (custom_dir TEXT); CREATE TABLE profiles (path TEXT, name TEXT, game_version TEXT, mod_loader TEXT)',
  );
  db.prepare('INSERT INTO settings VALUES (?)').run(custom);
  db.exec('BEGIN EXCLUSIVE');
  const refresh = (saved = [folder, profile]) => scan({ modrinth: [root] }, saved, bundledMods(bundled));
  assert.equal(refresh([folder])[0].installed, '0.1.0');
  write(path.join(root, 'launcher_profiles.json'), {
    profiles: { pack: { name: 'Pack', gameDir: folder, lastVersionId: 'fabric-loader-0.20.1-26.3' } },
  });
  const [viaLauncher] = scan({ vanilla: [root], modrinth: [root] }, [], bundledMods(bundled));
  assert.equal(viaLauncher.installed, '0.1.0');
  assert.deepEqual(
    refresh().map((i) => i.installed),
    ['0.1.0'],
  );
  write(path.join(folder, 'minecraftinstance.json'), { gameVersion: '26.3', baseModLoader: { name: 'fabric' } });
  assert.equal(refresh([folder])[0].installed, '0.1.0');
  assert.deepEqual(
    refresh().map((i) => i.installed),
    ['0.1.0'],
  );
  db.exec('ROLLBACK');
  assert.deepEqual(
    refresh().map((i) => [i.launcher, i.installed]),
    [['Modrinth App', '0.1.0']],
  );
  assert.ok(fs.existsSync(previous));
});

test('stale and locked Modrinth recovery protects linked mods through explicit install and retries', {
  skip: process.platform === 'win32',
}, async (ctx) => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'litescape-mr-'));
  ctx.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const dir = path.join(root, 'profiles', 'Workshop');
  const mods = path.join(dir, 'mods');
  const external = path.join(root, 'shared.jar');
  const link = path.join(mods, 'current.jar');
  const bundled = path.join(root, 'bundled');
  jar(external, { id: 'litweb', version: '0.7.0+26.3' });
  const before = fs.readFileSync(external);
  jar(path.join(bundled, 'new.jar'), { id: 'litweb', version: '0.6.0+26.3', depends: { minecraft: '26.3' } });
  jar(path.join(mods, 'api.jar'), { id: 'fabric-api', version: '1+26.3' });
  const db = new DatabaseSync(path.join(root, 'app.db'));
  ctx.after(() => db.close());
  db.exec(`CREATE TABLE profiles (path TEXT, name TEXT, game_version TEXT, mod_loader TEXT);
    INSERT INTO profiles VALUES ('Removed','Gone','1.21.11','fabric')`);
  const refresh = () => scan({ modrinth: [root] }, [dir], bundledMods(bundled))[0];
  const ready = refresh();
  assert.equal(ready.blocker, null);
  fs.symlinkSync(external, link);
  const request = ctx.mock.method(globalThis, 'fetch', async () => {
    throw new Error('Unexpected download');
  });
  const warning = /Check for links in the mods folder/;
  await assert.rejects(installInstance(ready), warning);
  for (const locked of [false, true]) {
    if (locked) db.exec('BEGIN EXCLUSIVE');
    const blocked = refresh();
    assert.equal(blocked.launcher, 'Modrinth App');
    assert.match(blocked.blocker, warning);
    await assert.rejects(installInstance(blocked), warning);
    assert.throws(() => install(dir, blocked.mod), warning);
    assert.equal(fs.readlinkSync(link), external);
    assert.deepEqual(fs.readFileSync(external), before);
    assert.deepEqual(fs.readdirSync(mods).sort(), ['api.jar', 'current.jar']);
    if (locked) db.exec('ROLLBACK');
  }
  assert.equal(request.mock.callCount(), 0);
  fs.unlinkSync(link);
  fs.symlinkSync(path.join(root, 'missing.jar'), link);
  assert.match(refresh().blocker, warning);
  fs.unlinkSync(link);
  const file = {
    filename: 'malilib.jar',
    url: 'https://cdn.modrinth.com/malilib.jar',
    hashes: { sha512: crypto.createHash('sha512').update('download').digest('hex') },
  };
  request.mock.mockImplementation(async (url) => {
    if (url !== file.url) return Response.json([{ files: [file] }]);
    fs.symlinkSync(external, link);
    return new Response('download');
  });
  await assert.rejects(installInstance(refresh(), refresh), warning);
  assert.equal(fs.readlinkSync(link), external);
  assert.deepEqual(fs.readdirSync(mods).sort(), ['api.jar', 'current.jar']);
  fs.unlinkSync(link);
  for (const id of ['malilib', 'litematica']) jar(path.join(mods, `${id}.jar`), { id, version: '1' });
  await installInstance(refresh(), refresh);
  assert.equal(refresh().installed, '0.6.0+26.3');
  assert.deepEqual(fs.readFileSync(external), before);
});

test('Modrinth recovery ignores linked jars and oversized metadata but accepts a large jar', (ctx) => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'litescape-mr-'));
  ctx.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const api = { id: 'fabric-api', version: '1+26.3' };
  const file = (name) => path.join(root, 'profiles', name, 'mods', 'api.jar');
  const external = path.join(root, 'external.jar');
  jar(external, api);
  if (process.platform !== 'win32') {
    fs.mkdirSync(path.dirname(file('Linked')), { recursive: true });
    fs.symlinkSync(external, file('Linked'));
  }
  jar(file('Oversized'), { ...api, description: 'a'.repeat(1024 * 1024) });
  // A sparse zip with a small manifest and 17 MiB of unrelated content before its central directory.
  const data = fs.readFileSync(external);
  const offset = data.readUInt32LE(data.length - 6);
  const gap = 17 * 1024 * 1024;
  const large = file('Large');
  write(large, '');
  const fd = fs.openSync(large, 'w');
  try {
    fs.writeSync(fd, data.subarray(0, offset));
    data.writeUInt32LE(offset + gap, data.length - 6);
    fs.writeSync(fd, data.subarray(offset), 0, data.length - offset, offset + gap);
  } finally {
    fs.closeSync(fd);
  }
  assert.deepEqual(
    scan({ modrinth: [root] }, [], []).map((i) => i.name),
    ['Large'],
  );
});

test('Modrinth recovers only direct Fabric profiles with a missing, broken, locked or stale index', (ctx) => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'litescape-mr-'));
  ctx.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const library = path.join(root, 'profiles');
  const pack = path.join(library, 'Pack');
  const bare = path.join(library, 'Bare');
  const api = { id: 'fabric-api', version: '1+26.3' };
  jar(path.join(pack, 'mods', 'api.jar'), api);
  jar(path.join(library, 'Nested', 'Another', 'mods', 'api.jar'), api);
  write(path.join(bare, 'mods', 'bad.jar'), 'invalid');
  fs.symlinkSync(pack, path.join(library, 'Alias'), 'junction');
  const linked = path.join(library, 'Linked');
  fs.mkdirSync(linked);
  fs.symlinkSync(path.join(pack, 'mods'), path.join(linked, 'mods'), 'junction');
  const file = path.join(root, 'app.db');
  const check = () =>
    assert.deepEqual(
      scan({ modrinth: [root] }, [pack, bare], []).map((i) => [i.launcher, i.mc]),
      [
        ['Folder', null],
        ['Modrinth App', '26.3'],
      ],
    );
  check();
  assert.ok(!fs.existsSync(file));
  write(file, 'broken');
  check();
  fs.rmSync(file);
  const db = new DatabaseSync(file);
  ctx.after(() => db.close());
  db.exec(`CREATE TABLE profiles (path TEXT, name TEXT, game_version TEXT, mod_loader TEXT);
    INSERT INTO profiles VALUES ('Deleted','Gone','1.21.11','fabric')`);
  check();
  db.exec('BEGIN EXCLUSIVE');
  check();
  db.exec("ROLLBACK; INSERT INTO profiles VALUES ('Pack','Official name','1.21.11','forge')");
  const [indexed] = scan({ modrinth: [root] }, [pack], []);
  assert.deepEqual([indexed.name, indexed.mc, indexed.blocker], ['Official name', '1.21.11', 'Not a Fabric instance']);
});

test('Modrinth roots follow the platform data directory, Flatpak and the Theseus settings override', () => {
  const home = os.tmpdir();
  const data = path.join(home, 'data');
  assert.deepEqual(defaultRoots(home, 'darwin', {}).modrinth, [
    path.join(home, 'Library', 'Application Support', 'ModrinthApp'),
  ]);
  assert.deepEqual(defaultRoots(home, 'win32', { APPDATA: data }).modrinth, [path.join(data, 'ModrinthApp')]);
  assert.deepEqual(defaultRoots(home, 'linux', { XDG_DATA_HOME: data }).modrinth, [
    path.join(data, 'ModrinthApp'),
    path.join(home, '.var', 'app', 'com.modrinth.ModrinthApp', 'data', 'ModrinthApp'),
  ]);
  assert.deepEqual(defaultRoots(home, 'linux', { THESEUS_CONFIG_DIR: data }).modrinth, [data]);
});

test('Prism scans Qt-escaped libraries once without merging same-named profiles', (ctx) => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'litescape-prism-'));
  ctx.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const primary = path.join(root, '@Main, Library');
  const extra = path.join(root, 'More Packs');
  const third = path.join(root, process.platform === 'win32' ? '日本語' : '日本語 "A" \\ B');
  for (const dir of [primary, extra, third]) {
    write(path.join(dir, 'Build', 'mmc-pack.json'), { components: [{ uid: 'net.minecraft', version: '1.21.11' }] });
  }
  const alias = path.join(root, 'alias');
  fs.symlinkSync(extra, alias, 'junction');
  const shared = path.join(primary, 'Build', 'minecraft');
  fs.mkdirSync(shared);
  fs.symlinkSync(shared, path.join(third, 'Build', 'minecraft'), 'junction');
  const dirs = ['More Packs', third, './More Packs', alias, 'missing'];
  const settings = JSON.stringify(JSON.stringify(dirs));
  write(
    path.join(root, 'prismlauncher.cfg'),
    `[General]\r\nInstanceDir="@@Main, Library"\r\nAdditionalInstanceDirs=${settings}\r\n`,
  );
  const other = path.join(root, 'flatpak');
  write(path.join(other, 'prismlauncher.cfg'), 'InstanceDir=../alias\n');
  const found = scan({ prism: [root, other] }, [path.join(alias, 'Build')], []);
  assert.deepEqual(
    found.map((instance) => instance.dir),
    [shared, path.join(extra, 'Build', '.minecraft'), path.join(third, 'Build', 'minecraft')],
  );
  assert.ok(found.every((instance) => instance.launcher === 'Prism Launcher' && instance.mc === '1.21.11'));
});

test('Prism keeps the default library with missing, malformed or mixed additional directories', (ctx) => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'litescape-prism-'));
  ctx.after(() => fs.rmSync(root, { recursive: true, force: true }));
  write(path.join(root, 'instances', 'Home', 'mmc-pack.json'), {});
  write(path.join(root, 'Extra Library', 'Survival', 'mmc-pack.json'), {});
  write(path.join(root, 'Extra Library', 'Broken', 'mmc-pack.json'), { components: {} });
  write(path.join(root, 'unlisted', 'mmc-pack.json'), {});
  const names = () => scan({ prism: [root] }, [], []).map((instance) => instance.name);
  assert.deepEqual(names(), ['Home']);
  const config = path.join(root, 'prismlauncher.cfg');
  for (const value of ['', '[]', 'null', '{}', '["Extra Library"', '"Extra Library"']) {
    write(config, `AdditionalInstanceDirs=${value}`);
    assert.deepEqual(names(), ['Home']);
  }
  for (const value of [String.raw`[\"Extra Library\"]`, '["",null,42,{},"  ","Extra Library"]']) {
    write(config, `AdditionalInstanceDirs=${value}`);
    assert.deepEqual(names(), ['Home', 'Survival']);
  }
  write(config, 'InstanceDir=offline\nAdditionalInstanceDirs=["Extra Library"]');
  assert.deepEqual(names(), ['Survival']);
});

test('finds instances in each launcher and installs only where the mod can load', () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'litescape-'));
  const libs = path.join(tmp, 'libs');
  jar(path.join(libs, 'litescape-0.2.0+26.3.jar'), {
    id: 'litweb',
    version: '0.2.0+26.3',
    depends: { minecraft: '~26.3' },
  });
  jar(path.join(libs, 'litescape-0.2.0+1.21.11.jar'), {
    id: 'litweb',
    version: '0.2.0+1.21.11',
    depends: { minecraft: '1.21.11' },
  });
  jar(path.join(libs, 'litescape-0.1.9+26.3.jar'), {
    id: 'litweb',
    version: '0.1.9+26.3',
    depends: { minecraft: '~26.3' },
  });
  write(path.join(libs, 'litescape-0.2.0+26.3-sources.jar'), 'not a mod');
  const mods = bundledMods(libs);
  assert.deepEqual(mods.map((m) => m.version).sort(), ['0.1.9+26.3', '0.2.0+1.21.11', '0.2.0+26.3']);

  // Prism: one ready instance (with an old copy of the mod under another name), one on the wrong version.
  const prism = path.join(tmp, 'prism');
  write(path.join(prism, 'prismlauncher.cfg'), 'InstanceDir=inst\n');
  const ready = path.join(prism, 'inst', 'build', '.minecraft');
  write(path.join(prism, 'inst', 'build', 'instance.cfg'), 'name=Build world\n');
  write(path.join(prism, 'inst', 'build', 'mmc-pack.json'), {
    components: [
      { uid: 'net.minecraft', version: '26.3' },
      { uid: 'net.fabricmc.fabric-loader', version: '0.20.1' },
    ],
  });
  jar(path.join(ready, 'mods', 'fabric-api.jar'), { id: 'fabric-api', version: '0.167.0' });
  jar(path.join(ready, 'mods', 'litematica.jar'), { id: 'litematica', version: '0.29.1' });
  jar(path.join(ready, 'mods', 'old-viewer.jar'), { id: 'litweb', version: '0.1.0' });
  write(path.join(prism, 'inst', 'old', 'mmc-pack.json'), {
    components: [
      { uid: 'net.minecraft', version: '1.21.11' },
      { uid: 'net.fabricmc.fabric-loader', version: '0.18.4' },
    ],
  });
  write(path.join(prism, 'inst', 'ancient', 'mmc-pack.json'), {
    components: [
      { uid: 'net.minecraft', version: '1.20.4' },
      { uid: 'net.fabricmc.fabric-loader', version: '0.15.0' },
    ],
  });

  // Folders added by hand: one that only says its version through Fabric API's, one that says nothing.
  const folder = path.join(tmp, 'my-pack');
  jar(path.join(folder, 'mods', 'fabric-api.jar'), { id: 'fabric-api', version: '0.141.6+1.21.11' });
  const bare = path.join(tmp, 'bare');
  fs.mkdirSync(bare);

  // CurseForge: a Forge instance. The BOM is what the CurseForge app writes.
  const cf = path.join(tmp, 'cf');
  write(
    path.join(cf, 'Forge pack', 'minecraftinstance.json'),
    `﻿${JSON.stringify({ name: 'Forge pack', gameVersion: '26.3', baseModLoader: { name: 'forge-60.0.1' } })}`,
  );

  // Modrinth App: a Fabric profile without Fabric API, in a custom data folder.
  const mr = path.join(tmp, 'modrinth');
  const custom = path.join(tmp, 'modrinth-data');
  fs.mkdirSync(mr);
  fs.mkdirSync(path.join(custom, 'profiles', 'fo'), { recursive: true });
  const db = new DatabaseSync(path.join(mr, 'app.db'));
  db.exec(
    'CREATE TABLE settings (custom_dir TEXT); CREATE TABLE profiles (path TEXT, name TEXT, game_version TEXT, mod_loader TEXT)',
  );
  db.prepare('INSERT INTO settings VALUES (?)').run(custom);
  db.prepare('INSERT INTO profiles VALUES (?, ?, ?, ?)').run('fo', 'Fabulously Optimized', '26.3', 'fabric');
  db.close();

  // Vanilla launcher: a Fabric profile in its own folder, plus the default profile, which is skipped.
  const mc = path.join(tmp, 'minecraft');
  const vanillaDir = path.join(tmp, 'vanilla-fabric');
  write(path.join(mc, 'launcher_profiles.json'), {
    profiles: {
      a: { name: '', type: 'latest-release', lastVersionId: 'latest-release' },
      b: { name: 'fabric', type: 'custom', lastVersionId: 'fabric-loader-0.20.1-26.3', gameDir: vanillaDir },
    },
  });
  jar(path.join(vanillaDir, 'mods', 'fapi.jar'), { id: 'fabric-api-base', provides: ['fabric-api'] });

  const roots = { vanilla: [mc], prism: [prism], modrinth: [mr], curseforge: [cf, path.join(tmp, 'missing')] };
  const byName = () => Object.fromEntries(scan(roots, [folder, bare], mods).map((i) => [i.name, i]));
  let found = byName();
  assert.deepEqual(Object.keys(found).sort(), [
    'Build world',
    'Fabulously Optimized',
    'Forge pack',
    'ancient',
    'bare',
    'fabric',
    'my-pack',
    'old',
  ]);
  assert.equal(found['Build world'].blocker, null);
  assert.equal(found['Build world'].mod.version, '0.2.0+26.3');
  assert.equal(found['Build world'].installed, '0.1.0');
  assert.equal(found['Build world'].dir, ready);
  assert.equal(found.fabric.blocker, null);
  assert.deepEqual(found.fabric.missing, ['malilib', 'litematica']);
  assert.equal(found.old.blocker, null);
  assert.equal(found.old.mod.version, '0.2.0+1.21.11');
  assert.equal(found.ancient.blocker, 'Minecraft 1.20.4. Litescape needs 1.21.11 to 26.3.');
  assert.equal(found['my-pack'].mc, '1.21.11');
  assert.equal(found['my-pack'].mod.version, '0.2.0+1.21.11');
  assert.match(found.bare.blocker, /Can't tell which Minecraft version/);
  assert.equal(found['Forge pack'].blocker, 'Not a Fabric instance');
  assert.equal(found['Fabulously Optimized'].blocker, null);
  assert.deepEqual(found['Fabulously Optimized'].missing, ['fabric-api', 'malilib', 'litematica']);
  assert.equal(found['Fabulously Optimized'].dir, path.join(custom, 'profiles', 'fo'));

  install(ready, found['Build world'].mod);
  assert.deepEqual(fs.readdirSync(path.join(ready, 'mods')).sort(), [
    'fabric-api.jar',
    'litematica.jar',
    'litescape-0.2.0+26.3.jar',
  ]);
  found = byName();
  assert.equal(found['Build world'].installed, '0.2.0+26.3');

  install(vanillaDir, found.fabric.mod);
  uninstall(vanillaDir);
  assert.deepEqual(fs.readdirSync(path.join(vanillaDir, 'mods')), ['fapi.jar']);

  fs.rmSync(tmp, { recursive: true });
});

const versionsUrl = 'https://api.modrinth.com/v2/project/fabric-api/version';

function limited(after) {
  return new Response('busy', { status: 429, headers: after == null ? {} : { 'Retry-After': after } });
}

test('dependency GETs respect Retry-After seconds and dates and release rejected bodies', async (ctx) => {
  const now = Date.UTC(2026, 1, 1);
  ctx.mock.timers.enable({ apis: ['Date'], now });
  const waits = [];
  ctx.mock.method(timers, 'setTimeout', async (ms) => {
    waits.push(ms);
    ctx.mock.timers.tick(ms);
  });
  const busy = [limited('2'), limited(new Date(now + 5000).toUTCString())];
  const responses = [...busy, Response.json(['ready'])];
  const request = ctx.mock.method(globalThis, 'fetch', async () => responses.shift());
  assert.deepEqual(await get(versionsUrl), ['ready']);
  assert.deepEqual(waits, [2000, 3000]);
  assert.ok(busy.every((response) => response.bodyUsed));
  assert.equal(new Set(request.mock.calls.map((call) => call.arguments[1].signal)).size, 1);
});

test('429 retries are bounded even without usable headers, and other errors are final', async (ctx) => {
  const waits = [];
  ctx.mock.method(timers, 'setTimeout', async (ms) => waits.push(ms));
  const responses = [limited(), limited('invalid'), limited('0'), limited('60'), new Response(null, { status: 404 })];
  const request = ctx.mock.method(globalThis, 'fetch', async () => responses.shift());
  await assert.rejects(get(versionsUrl), /api.modrinth.com answered 429/);
  assert.deepEqual(waits, [1000, 2000]);
  await assert.rejects(get(versionsUrl), /answered 429/);
  await assert.rejects(get(versionsUrl), /answered 404/);
  assert.equal(request.mock.callCount(), 5);
  assert.deepEqual(waits, [1000, 2000]);
});

test('cancelling a pending rate-limit wait stops the next request', async (ctx) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'litescape-cancel-'));
  ctx.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const controller = new AbortController();
  const request = ctx.mock.method(globalThis, 'fetch', async () => limited('10'));
  const pending = installDeps(dir, '1.21.11', ['fabric-api'], controller.signal);
  const rejected = assert.rejects(pending, { name: 'AbortError' });
  await timers.setImmediate();
  controller.abort();
  await rejected;
  await assert.rejects(installDeps(dir, '1.21.11', [], controller.signal), { name: 'AbortError' });
  assert.equal(request.mock.callCount(), 1);
  assert.deepEqual(fs.readdirSync(path.join(dir, 'mods')), []);
});

test('Modrinth metadata and jar retries share a deadline and still check the hash before writing', async (ctx) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'litescape-retry-'));
  ctx.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  ctx.mock.timers.enable({ apis: ['Date'], now: Date.UTC(2026, 1, 1) });
  const waits = [];
  ctx.mock.method(timers, 'setTimeout', async (ms) => {
    waits.push(ms);
    ctx.mock.timers.tick(ms);
  });
  const file = {
    filename: 'fabric-api.jar',
    url: 'https://cdn.modrinth.com/fabric-api.jar',
    hashes: { sha512: crypto.createHash('sha512').update('good').digest('hex') },
  };
  const metadata = () => Response.json([{ files: [file] }]);
  const responses = [limited('45'), metadata(), limited('16'), metadata(), limited('0'), new Response('bad')];
  ctx.mock.method(globalThis, 'fetch', async () => responses.shift());
  const installFabric = () => installDeps(dir, '1.21.11', ['fabric-api']);
  await assert.rejects(installFabric(), /cdn.modrinth.com answered 429/);
  assert.deepEqual(waits, [45000]);
  await assert.rejects(installFabric(), /failed its checksum/);
  assert.deepEqual(fs.readdirSync(path.join(dir, 'mods')), []);
  responses.push(metadata(), limited('1'), new Response('good'));
  await installFabric();
  assert.equal(fs.readFileSync(path.join(dir, 'mods', file.filename), 'utf8'), 'good');
});

test('creates a Minecraft Launcher instance and downloads the dependencies it lacks', async (t) => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'litescape-'));
  const files = {};
  for (const id of ['fabric-api', 'malilib', 'litematica']) {
    jar(path.join(tmp, 'cdn', `${id}.jar`), { id, version: '1.0.0' });
    files[`https://cdn.modrinth.com/${id}.jar`] = fs.readFileSync(path.join(tmp, 'cdn', `${id}.jar`));
  }
  const sha512 = (b) => crypto.createHash('sha512').update(b).digest('hex');
  let corrupt = false;
  let profileId = '../../evil';
  t.mock.method(globalThis, 'fetch', async (url) => {
    const u = new URL(url);
    const json = (body) => new Response(JSON.stringify(body));
    if (u.host === 'meta.fabricmc.net') {
      return u.pathname.endsWith('/profile/json')
        ? json({ id: profileId, inheritsFrom: '26.3' })
        : json([
            { loader: { version: '0.21.0-beta', stable: false } },
            { loader: { version: '0.20.1', stable: true } },
          ]);
    }
    if (u.host === 'api.modrinth.com') {
      assert.equal(u.searchParams.get('game_versions'), '["26.3"]');
      const slug = u.pathname.split('/')[3];
      const fileUrl = `https://cdn.modrinth.com/${slug}.jar`;
      const hash = corrupt ? 'bad' : sha512(files[fileUrl]);
      return json([
        {
          version_type: 'release',
          files: [{ primary: true, url: fileUrl, filename: `${slug}.jar`, hashes: { sha512: hash } }],
        },
      ]);
    }
    return files[url] ? new Response(files[url]) : new Response('', { status: 404 });
  });

  const mc = path.join(tmp, 'minecraft');
  await assert.rejects(createInstance(mc, '26.3'), /Minecraft Launcher not found/);
  write(path.join(mc, 'launcher_profiles.json'), { profiles: { other: { name: 'Mine', lastVersionId: '26.3' } } });
  await assert.rejects(createInstance(mc, '26.3'), /expected fabric-loader-0.20.1-26.3/);
  profileId = 'fabric-loader-0.20.1-26.3';
  const dir = await createInstance(mc, '26.3');
  assert.equal(dir, path.join(mc, 'litescape'));
  const profiles = JSON.parse(fs.readFileSync(path.join(mc, 'launcher_profiles.json'), 'utf8')).profiles;
  assert.equal(profiles.other.name, 'Mine');
  assert.equal(profiles.litescape.lastVersionId, 'fabric-loader-0.20.1-26.3');
  assert.ok(fs.existsSync(path.join(mc, 'versions', 'fabric-loader-0.20.1-26.3', 'fabric-loader-0.20.1-26.3.json')));

  corrupt = true;
  await assert.rejects(installDeps(dir, '26.3'), /failed its checksum/);
  assert.deepEqual(fs.readdirSync(path.join(dir, 'mods')), []);
  corrupt = false;
  jar(path.join(dir, 'mods', 'my-fapi.jar'), { id: 'fabric-api', version: '0.1.0' });
  await installDeps(dir, '26.3');
  assert.deepEqual(fs.readdirSync(path.join(dir, 'mods')).sort(), ['litematica.jar', 'malilib.jar', 'my-fapi.jar']);

  const [litescape] = scan({ vanilla: [mc] }, [], []).filter((i) => i.name === 'Litescape');
  assert.equal(litescape.blocker, null);
  assert.deepEqual(litescape.missing, []);

  // Again for the same Minecraft version keeps the mods. From an older version, its Fabric API and Litematica go, and
  // the player's own mods stay.
  jar(path.join(dir, 'mods', 'sodium.jar'), { id: 'sodium', version: '1.0.0' });
  await createInstance(mc, '26.3');
  assert.equal(fs.readdirSync(path.join(dir, 'mods')).length, 4);
  // The Microsoft Store launcher has its own profiles.
  const store = path.join(mc, 'launcher_profiles_microsoft_store.json');
  write(store, { profiles: { litescape: { name: 'Litescape', lastVersionId: 'fabric-loader-0.19.0-26.2' } } });
  fs.rmSync(path.join(mc, 'launcher_profiles.json'));
  const outside = path.join(tmp, 'external');
  const ownMods = path.join(dir, 'mods');
  fs.renameSync(ownMods, outside);
  fs.symlinkSync(outside, ownMods, 'junction');
  const before = fs.readFileSync(store);
  await assert.rejects(createInstance(mc, '26.3'), /verify the mod files/);
  assert.equal(fs.readdirSync(outside).length, 4);
  assert.deepEqual(fs.readFileSync(store), before);
  fs.unlinkSync(ownMods);
  fs.renameSync(outside, ownMods);
  await assert.rejects(
    createInstance(mc, '26.3', async () => [{ dir, profileId: 'other' }]),
    /share a mods folder/,
  );
  assert.equal(fs.readdirSync(ownMods).length, 4);
  await createInstance(mc, '26.3');
  assert.deepEqual(fs.readdirSync(path.join(dir, 'mods')), ['sodium.jar']);
  const inStore = JSON.parse(fs.readFileSync(store, 'utf8')).profiles.litescape;
  assert.equal(inStore.lastVersionId, 'fabric-loader-0.20.1-26.3');
  assert.equal(fs.existsSync(path.join(mc, 'launcher_profiles.json')), false);
  fs.rmSync(tmp, { recursive: true });
});

test('portable and running games need confirmed metadata and stale or linked files block installation', async (ctx) => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'litescape-portable-'));
  ctx.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const dir = path.join(root, 'Pack');
  const game = path.join(dir, 'options.txt');
  const mods = path.join(dir, 'mods');
  const api = path.join(mods, 'api.jar');
  const bundle = path.join(root, 'bundled');
  jar(path.join(bundle, 'new.jar'), { id: 'litweb', version: '0.6.0', depends: { minecraft: '26.3' } });
  jar(api, { id: 'fabric-api', version: '1+26.3' });
  const refresh = (roots) => scan(roots, [], bundledMods(bundle));
  assert.deepEqual(refresh({ running: [dir] }), []);
  write(game, 'version:4325');
  const [running] = refresh({ running: [dir] });
  assert.equal(running.launcher, 'Running game');
  assert.equal(running.mc, '26.3');
  assert.match(running.blocker, /verify Fabric/);
  await assert.rejects(installInstance(running), /verify Fabric/);
  const roots = { library: [root], running: [dir] };
  const config = path.join(dir, 'instance.json');
  const pack = { id: '26.3', launcher: { name: 'Pack', loaderVersion: { type: 'Fabric' } } };
  write(config, pack);
  const rows = refresh(roots);
  assert.equal(rows.length, 1);
  assert.equal(rows[0].blocker, null);
  write(config, { ...pack, id: '1.21.11' });
  const [changed] = refresh(roots);
  assert.notEqual(changed.key, rows[0].key);
  assert.match(changed.blocker, /verify Fabric/);
  write(config, pack);
  const resolve = fs.realpathSync.native;
  const denied = ctx.mock.method(fs.realpathSync, 'native', (file) => {
    if (file === mods) throw Object.assign(new Error('denied'), { code: 'EACCES' });
    return resolve(file);
  });
  assert.equal(refresh(roots)[0].unsafe, true);
  await assert.rejects(installInstance(rows[0]), /verify the mod files/);
  denied.mock.restore();
  const storage = path.join(root, 'storage');
  fs.renameSync(mods, storage);
  fs.symlinkSync(storage, mods, 'junction');
  await assert.rejects(installInstance(rows[0]), /verify the mod files/);
  assert.throws(() => uninstall(dir), /verify the mod files/);
  assert.deepEqual(fs.readdirSync(storage), ['api.jar']);
});

test('directly selecting an isolated game respects its launcher even with stale Fabric API', (ctx) => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'litescape-manual-'));
  ctx.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const pcl = path.join(root, 'versions', 'Forge');
  const gd = path.join(root, 'Pack', 'instance');
  const pack = path.join(root, 'versions', 'Builder');
  const mods = [{ mc: '26.3', version: '1' }];
  for (const dir of [gd, pcl]) jar(path.join(dir, 'mods', 'api.jar'), { id: 'fabric-api', version: '1+26.3' });
  write(path.join(gd, '..', 'instance.json'), {
    name: 'Pack',
    game_configuration: { version: { release: '1.21.11', modloaders: [{ type: 'forge' }] } },
  });
  write(path.join(pcl, 'Forge.json'), {
    id: 'Forge',
    inheritsFrom: '1.21.11',
    libraries: [{ name: 'net.minecraftforge:forge:1' }],
  });
  write(path.join(pcl, 'PCL', 'Setup.ini'), 'VersionArgumentIndieV2:True');
  for (const i of scan({}, [pcl, gd], mods)) {
    assert.equal(i.loader, 'Forge');
    assert.equal(i.blocker, 'Not a Fabric instance');
  }
  write(path.join(pack, 'Builder.json'), {
    id: 'Builder',
    inheritsFrom: '26.3',
    libraries: [{ name: 'net.fabricmc:fabric-loader:1' }],
  });
  write(path.join(pack, 'hmclversion.cfg'), { gameDirType: 0, usesGlobal: false });
  write(path.join(pack, 'modpack.cfg'), {});
  const [builder] = scan({ library: [root] }, [], mods).filter((i) => i.name === 'Builder');
  assert.equal(builder.dir, pack);
  assert.equal(builder.blocker, null);
  write(path.join(pack, 'PCL', 'Setup.ini'), 'VersionArgumentIndieV2:True');
  jar(path.join(pack, 'mods', 'api.jar'), { id: 'fabric-api', version: '1+26.3' });
  assert.match(scan({}, [pack], mods)[0].blocker, /verify Fabric/);
});

test('shared official profiles have distinct actions, a warning and one jar inspection per scan', (ctx) => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'litescape-shared-'));
  ctx.after(() => fs.rmSync(root, { recursive: true, force: true }));
  write(path.join(root, 'launcher_profiles.json'), {
    profiles: {
      a: { name: 'Team', lastVersionId: 'fabric-loader-0.18.4-26.3' },
      b: { name: 'Team', lastVersionId: 'fabric-loader-0.19.1-26.3' },
    },
  });
  const file = path.join(root, 'mods', 'old.jar');
  jar(file, { id: 'litweb', version: '0.1' });
  const opened = ctx.mock.method(fs, 'openSync');
  const rows = scan({ vanilla: [root] }, [], []);
  assert.equal(rows.length, 2);
  assert.ok(rows.every((i) => i.shared));
  assert.notEqual(rows[0].key, rows[1].key);
  assert.equal(opened.mock.calls.filter((c) => c.arguments[0] === file).length, 1);
  write(path.join(root, 'mmc-pack.json'), {
    components: [
      { uid: 'net.minecraft', version: '26.3' },
      { uid: 'net.minecraft', version: '1.21.11' },
      { uid: 'net.fabricmc.fabric-loader' },
    ],
  });
  assert.match(scan({}, [root], [{ mc: '26.3', version: '1' }])[0].blocker, /verify Fabric/);
});

test('a loader change during download stops the first write, and existing temporary links stay untouched', async (ctx) => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'litescape-check-'));
  ctx.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const dir = path.join(root, 'Pack');
  const file = path.join(root, 'libs', 'lit.jar');
  jar(file, { id: 'litweb', version: '1', depends: { minecraft: '26.3' } });
  const save = (type) =>
    write(path.join(dir, 'instance.json'), { id: '26.3', launcher: { name: 'Pack', loaderVersion: { type } } });
  save('Fabric');
  const lookup = () => scan({ library: [dir] }, [], bundledMods(path.dirname(file)))[0];
  const download = {
    filename: 'api.jar',
    url: 'https://cdn.modrinth.com/api.jar',
    hashes: { sha512: crypto.createHash('sha512').update('download').digest('hex') },
  };
  ctx.mock.method(globalThis, 'fetch', async (url) => {
    if (url !== download.url) return Response.json([{ files: [download] }]);
    save('Forge');
    return new Response('download');
  });
  const row = lookup();
  await assert.rejects(installInstance(row, lookup), /instance changed/);
  assert.deepEqual(fs.readdirSync(path.join(dir, 'mods')), []);
  const outside = path.join(root, 'untouched');
  write(outside, 'original');
  for (const name of ['api.jar.part', 'lit.jar.part']) fs.linkSync(outside, path.join(dir, 'mods', name));
  await installDeps(dir, '26.3', ['fabric-api']);
  install(dir, row.mod);
  assert.equal(fs.readFileSync(outside, 'utf8'), 'original');
});

test('a newly shared Modrinth destination invalidates actions, even through a linked mods folder', (ctx) => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'litescape-mr-share-'));
  ctx.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const dir = path.join(root, 'profiles', 'Pack');
  const linked = path.join(root, 'Linked');
  const alias = path.join(root, 'Alias');
  const config = path.join(root, 'launcher_profiles.json');
  const mods = [
    { mc: '1.21.11', version: '1' },
    { mc: '26.3', version: '1' },
  ];
  const db = new DatabaseSync(path.join(root, 'app.db'));
  db.exec(`CREATE TABLE profiles (path TEXT, name TEXT, game_version TEXT, mod_loader TEXT);
    INSERT INTO profiles VALUES ('Pack','Pack','1.21.11','fabric')`);
  db.close();
  jar(path.join(dir, 'mods', 'old.jar'), { id: 'litweb', version: '0.1.0' });
  jar(path.join(dir, 'mods', 'api.jar'), { id: 'fabric-api', version: '1+1.21.11' });
  fs.symlinkSync(dir, alias, 'junction');
  fs.mkdirSync(linked);
  fs.symlinkSync(path.join(dir, 'mods'), path.join(linked, 'mods'), 'junction');
  const scanAll = () => scan({ modrinth: [root], vanilla: [root] }, [alias, dir], mods);
  const initial = scanAll();
  assert.equal(initial.length, 1);
  assert.ok(!initial[0].shared);
  for (const gameDir of [dir, linked]) {
    write(config, { profiles: { other: { name: 'Other', gameDir, lastVersionId: 'fabric-loader-0.19.1-26.3' } } });
    const rows = scanAll();
    assert.equal(rows.length, 2);
    assert.ok(rows.every((i) => i.shared && i.key !== initial[0].key));
    const pack = rows.find((i) => i.launcher === 'Modrinth App');
    assert.equal(pack.installed, '0.1.0');
    assert.equal(pack.blocker, null);
    const other = rows.find((i) => i.name === 'Other');
    assert.equal(other.unsafe, gameDir === linked);
    assert.ok(other.blocker);
  }
});

test('a weak library or running hint preserves an explicit folder unless the version conflicts', (ctx) => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'litescape-folder-'));
  ctx.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const game = path.join(root, 'Game');
  write(path.join(game, 'options.txt'), 'version:4325');
  jar(path.join(game, 'mods', 'api.jar'), { id: 'fabric-api', version: '1+26.3' });
  const mods = [{ mc: '26.3', version: '1' }];
  const roots = { library: [root], running: [game] };
  assert.ok(scan(roots, [], mods)[0].blocker);
  const [manual] = scan({}, [game], mods);
  assert.equal(manual.blocker, null);
  assert.deepEqual(scan(roots, [game], mods), [manual]);
  fs.mkdirSync(path.join(game, '.fabric/remappedJars/minecraft-1.21.11-0.18.0'), { recursive: true });
  assert.ok(scan(roots, [game], mods)[0].blocker);
  assert.ok(scan({}, [game], mods)[0].blocker);
});

test('local launcher records must agree across manual, search and configured libraries', async (ctx) => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'litescape-conflict-'));
  ctx.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const mods = [{ mc: '26.3', version: '1' }];
  for (const [kind, loader, stale, mc] of [
    ['GD', 'forge', 'fabric', '26.3'],
    ['GD', 'fabric', 'forge', '26.3'],
    ['AT', 'forge', 'fabric', '26.3'],
    ['AT', 'fabric', 'forge', '26.3'],
    ['AT', 'fabric', 'fabric', '1.21.11'],
  ]) {
    const parent = path.join(root, kind, loader, mc);
    const dir = kind === 'GD' ? path.join(parent, 'instance') : parent;
    write(
      path.join(parent, 'instance.json'),
      kind === 'GD'
        ? { name: 'Pack', game_configuration: { version: { release: '26.3', modloaders: [{ type: loader }] } } }
        : { id: '26.3', launcher: { name: 'Pack', loaderVersion: { type: loader } } },
    );
    write(path.join(dir, 'minecraftinstance.json'), { gameVersion: mc, baseModLoader: { name: stale } });
    for (const results of [
      scan({}, [dir], mods),
      scan({}, [parent], mods),
      scan({ library: [parent] }, [], mods),
      scan({ library: [dir] }, [], mods),
      scan({ curseforge: [path.dirname(dir)] }, [dir], mods),
    ]) {
      assert.ok(results.length);
      for (const row of results) {
        assert.ok(row.blocker, row.name);
        await assert.rejects(installInstance(row), /Fabric/);
      }
    }
    assert.ok(!fs.existsSync(path.join(dir, 'mods')));
  }
});

test('a new dependency or occupied download name cancels the write without duplicates', async (ctx) => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'litescape-deps-'));
  ctx.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const bundle = path.join(root, 'bundled');
  jar(path.join(bundle, 'lit.jar'), { id: 'litweb', version: '1', depends: { minecraft: '26.3' } });
  const dir = path.join(root, 'Pack');
  const mods = path.join(dir, 'mods');
  write(path.join(dir, 'instance.json'), { id: '26.3', launcher: { name: 'Pack', loaderVersion: { type: 'Fabric' } } });
  const lookup = () => scan({ library: [dir] }, [], bundledMods(bundle))[0];
  const download = {
    filename: 'new.jar',
    url: 'https://cdn.modrinth.com/new.jar',
    hashes: { sha512: crypto.createHash('sha512').update('data').digest('hex') },
  };
  const fetch = ctx.mock.method(globalThis, 'fetch');
  for (const id of ['fabric-api', 'malilib', 'litematica', 'unrelated']) {
    fs.rmSync(mods, { recursive: true, force: true });
    for (const dep of ['fabric-api', 'malilib', 'litematica']) {
      if (dep !== id && id !== 'unrelated') jar(path.join(mods, `${dep}.jar`), { id: dep, version: '1+26.3' });
    }
    const existing = path.join(mods, id === 'unrelated' ? download.filename : 'external.jar');
    let bytes;
    fetch.mock.mockImplementation(async (url) => {
      if (url !== download.url) return Response.json([{ files: [download] }]);
      jar(existing, { id, version: '1+26.3' });
      bytes = fs.readFileSync(existing);
      return new Response('data');
    });
    await assert.rejects(installInstance(lookup(), lookup), /instance changed|EEXIST/);
    assert.deepEqual(fs.readFileSync(existing), bytes);
    assert.equal(fs.readdirSync(mods).length, id === 'unrelated' ? 1 : 3);
  }
});

test('official launcher version IDs survive both profile files and linked games are blocked in either order', (ctx) => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'litescape-ids-'));
  ctx.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const dir = path.join(root, 'Game');
  const alias = path.join(root, 'Alias');
  jar(path.join(dir, 'mods', 'old.jar'), { id: 'litweb', version: '0.1' });
  fs.symlinkSync(dir, alias, 'junction');
  const files = ['launcher_profiles.json', 'launcher_profiles_microsoft_store.json'];
  for (const paths of [
    [dir, dir],
    [dir, alias],
    [alias, dir],
  ]) {
    for (const [n, file] of files.entries())
      write(path.join(root, file), {
        profiles: { a: { name: 'Pack', gameDir: paths[n], lastVersionId: `fabric-loader-0.19.${n}-26.3` } },
      });
    const rows = scan({ vanilla: [root] }, [], [{ mc: '26.3', version: '1' }]);
    assert.equal(rows.length, 2);
    assert.notEqual(rows[0].key, rows[1].key);
    for (const row of rows) {
      assert.ok(row.shared);
      assert.equal(row.unsafe, row.dir === alias);
      assert.equal(row.installed, row.unsafe ? null : '0.1');
    }
  }
});

test('Modrinth reads live WAL changes and leaves a closed index free of SQLite sidecars', (ctx) => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'litescape-wal-'));
  ctx.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const file = path.join(root, 'app.db');
  const db = new DatabaseSync(file);
  fs.mkdirSync(path.join(root, 'profiles', 'Pack'), { recursive: true });
  const refresh = () => scan({ modrinth: [root] }, [], [])[0];
  try {
    db.exec(`PRAGMA journal_mode=WAL;
      CREATE TABLE profiles(path TEXT, name TEXT, game_version TEXT, mod_loader TEXT);
      INSERT INTO profiles VALUES ('Pack','Live','26.3','fabric')`);
    assert.equal(refresh().name, 'Live');
    db.exec("UPDATE profiles SET name='Updated'");
    assert.equal(refresh().name, 'Updated');
  } finally {
    db.close();
  }
  const before = fs.readFileSync(file);
  assert.equal(refresh().name, 'Updated');
  assert.equal(refresh().name, 'Updated');
  assert.deepEqual(fs.readdirSync(root).sort(), ['app.db', 'profiles']);
  assert.deepEqual(fs.readFileSync(file), before);
});

test('hidden launcher owners prevent unconfirmed changes to an existing game', async (ctx) => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'litescape-owner-'));
  ctx.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const dir = path.join(root, 'litescape');
  const settings = path.join(root, 'launcher_profiles.json');
  const api = path.join(dir, 'mods', 'api.jar');
  jar(api, { id: 'fabric-api', version: '1+26.2' });
  jar(path.join(dir, 'mods', 'old.jar'), { id: 'litweb', version: '1' });
  const before = fs.readFileSync(api);
  const litescape = { name: 'Litescape', gameDir: dir, lastVersionId: 'fabric-loader-0.19.0-26.2' };
  write(settings, { profiles: { litescape } });
  const roots = { vanilla: [root], modrinth: [root] };
  const visit = (_fresh, includeOwners) => scan(roots, [], [{ mc: '26.2', version: '2' }], includeOwners);
  const [initial] = visit();
  assert.ok(!initial.shared);
  ctx.mock.method(globalThis, 'fetch', async (url) =>
    Response.json(
      url.endsWith('profile/json')
        ? { id: 'fabric-loader-0.20.1-26.3' }
        : [{ loader: { version: '0.20.1', stable: true } }],
    ),
  );
  for (const lastVersionId of ['latest-release', 'quilt-loader-0.26.1-26.3', null]) {
    if (lastVersionId) write(settings, { profiles: { litescape, other: { lastVersionId, gameDir: dir } } });
    else {
      write(settings, { profiles: { litescape } });
      const db = new DatabaseSync(path.join(root, 'app.db'));
      db.exec(`CREATE TABLE profiles (path TEXT,name TEXT,game_version TEXT,mod_loader TEXT);
        INSERT INTO profiles VALUES ('Linked','Linked','26.2','fabric')`);
      db.close();
      fs.mkdirSync(path.join(root, 'profiles'));
      fs.symlinkSync(dir, path.join(root, 'profiles', 'Linked'), 'junction');
    }
    const [current] = visit();
    assert.ok(current.shared);
    assert.notEqual(current.key, initial.key);
    assert.equal(current.installed, '1');
    await assert.rejects(createInstance(root, '26.3', visit), /share a mods folder/);
    if (lastVersionId) await assert.rejects(createInstance(root, '26.3'), /share a mods folder/);
    assert.deepEqual(fs.readFileSync(api), before);
    assert.equal(JSON.parse(fs.readFileSync(settings)).profiles.litescape.lastVersionId, litescape.lastVersionId);
    assert.ok(!fs.existsSync(path.join(root, 'versions')));
  }
});

test('saved GDLauncher games stay blocked when replaced with links and truncated cache evidence fails closed', async (ctx) => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'litescape-gdlink-'));
  ctx.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const pack = path.join(root, 'Pack');
  const dir = path.join(pack, 'instance');
  const real = path.join(root, 'Actual');
  write(path.join(pack, 'instance.json'), {
    name: 'Pack',
    game_configuration: { version: { release: '1.21.11', modloaders: [{ type: 'forge' }] } },
  });
  jar(path.join(dir, 'mods', 'api.jar'), { id: 'fabric-api', version: '1+26.3' });
  const mods = [{ mc: '26.3', version: '1' }];
  const scanPack = () => scan({ library: [root] }, [dir], mods);
  assert.equal(scanPack()[0].loader, 'Forge');
  fs.renameSync(dir, real);
  fs.symlinkSync(real, dir, 'junction');
  const [linked] = scanPack();
  assert.equal(linked.dir, dir);
  assert.equal(linked.unsafe, true);
  await assert.rejects(installInstance(linked), /verify the mod files/);
  assert.deepEqual(fs.readdirSync(path.join(real, 'mods')), ['api.jar']);
  const cache = path.join(real, '.fabric', 'remappedJars');
  for (let n = 0; n < 16; n++) fs.mkdirSync(path.join(cache, `minecraft-26.3-0.19.${n}`), { recursive: true });
  assert.equal(scan({}, [real], mods)[0].blocker, null);
  fs.mkdirSync(path.join(cache, 'minecraft-1.21.11-0.19.0'));
  assert.ok(scan({}, [real], mods)[0].blocker);
});

test('logical game paths with trailing separators cannot bypass Forge metadata or link checks', async (ctx) => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'litescape-logical-'));
  ctx.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const launcher = path.join(root, 'Launcher');
  const pack = path.join(root, 'Pack');
  const game = path.join(pack, 'instance');
  const link = path.join(root, 'alias');
  write(path.join(pack, 'instance.json'), {
    name: 'Forge',
    game_configuration: { version: { release: '26.3', modloaders: [{ type: 'forge' }] } },
  });
  jar(path.join(game, 'mods', 'api.jar'), { id: 'fabric-api', version: '1+26.3' });
  fs.symlinkSync(game, link, 'junction');
  const mods = [{ mc: '26.3', version: '2' }];
  for (const dir of [game, link]) {
    const gameDir = dir + path.sep;
    write(path.join(launcher, 'launcher_profiles.json'), {
      profiles: { a: { name: 'Team', gameDir, lastVersionId: 'fabric-loader-0.20.1-26.3' } },
    });
    for (const [row] of [scan({ vanilla: [launcher] }, [], mods), scan({}, [gameDir], mods)]) {
      assert.equal(row.dir, dir);
      assert.equal(row.unsafe, dir === link);
      assert.ok(row.blocker);
      await assert.rejects(installInstance(row), /Fabric|verify the mod files/);
    }
  }
  assert.throws(() => uninstall(link + path.sep), /verify the mod files/);
  assert.deepEqual(fs.readdirSync(path.join(game, 'mods')), ['api.jar']);
});

test('custom official profiles defeat jar-only inference in a remembered game', async (ctx) => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'litescape-custom-'));
  ctx.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const gameDir = path.join(root, 'Remembered');
  const mods = [{ mc: '26.3', version: '2' }];
  jar(path.join(gameDir, 'mods', 'api.jar'), { id: 'fabric-api', version: '1+26.3' });
  const scanAll = () => scan({ vanilla: [root] }, [gameDir], mods);
  const [initial] = scanAll();
  assert.equal(initial.blocker, null);
  for (const lastVersionId of ['Forge', 'quilt-loader-0.26.1-26.3', 'unknown']) {
    write(path.join(root, 'launcher_profiles.json'), {
      profiles: { custom: { name: 'Pack', gameDir, lastVersionId } },
    });
    const [row] = scanAll();
    assert.notEqual(initial.key, row.key);
    assert.ok(row.shared);
    assert.ok(row.blocker);
    await assert.rejects(installInstance(row), /verify Fabric/);
  }
});

test('PCL2 shared settings override inactive version files for both discovery and direct selection', (ctx) => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'litescape-pcl-shared-'));
  ctx.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const dir = path.join(root, 'versions', 'Game');
  write(path.join(dir, 'PCL', 'Setup.ini'), 'VersionArgumentIndieV2:False');
  write(path.join(dir, 'Game.json'), {
    id: 'Game',
    inheritsFrom: '26.3',
    libraries: [{ name: 'net.fabricmc:fabric-loader:1' }],
  });
  write(path.join(dir, 'options.txt'), 'version:4325');
  const inactive = path.join(dir, 'mods', 'old.jar');
  jar(inactive, { id: 'litweb', version: '0.1' });
  jar(path.join(root, 'mods', 'current.jar'), { id: 'litweb', version: '1' });
  const before = fs.readFileSync(inactive);
  const mods = [{ mc: '26.3', version: '1' }];
  for (const results of [
    scan({ library: [root] }, [], mods),
    scan({}, [dir], mods),
    scan({ library: [root] }, [dir], mods),
  ]) {
    assert.equal(results.length, 1);
    assert.equal(results[0].dir, root);
    assert.equal(results[0].installed, '1');
    assert.ok(results[0].shared);
  }
  assert.deepEqual(scan({ running: [dir] }, [], mods), []);
  assert.deepEqual(fs.readFileSync(inactive), before);
});

test('an uppercase unrelated jar blocks installation and survives removal even when it provides the mod ID', (ctx) => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'litescape-occupied-'));
  ctx.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const dir = path.join(root, 'Pack');
  const bundle = path.join(root, 'bundle');
  write(path.join(dir, 'instance.json'), { id: '26.3', launcher: { name: 'Pack', loaderVersion: { type: 'Fabric' } } });
  jar(path.join(bundle, 'litescape-26.3.jar'), { id: 'litweb', version: '2', depends: { minecraft: '26.3' } });
  const [mod] = bundledMods(bundle);
  const target = path.join(dir, 'mods', 'LITESCAPE-26.3.JAR');
  jar(target, { id: 'unrelated', version: '1', provides: ['litweb'] });
  const before = fs.readFileSync(target);
  const [row] = scan({ library: [root] }, [], [mod]);
  assert.ok(row.blocker);
  assert.equal(row.installed, null);
  assert.throws(() => install(dir, mod), /verify the mod files/);
  uninstall(dir);
  assert.deepEqual(fs.readFileSync(target), before);
  assert.deepEqual(fs.readdirSync(path.dirname(target)), [path.basename(target)]);
});
