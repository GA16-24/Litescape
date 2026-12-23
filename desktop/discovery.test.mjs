import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import { gdLibrary, hmclLibraries, searchLibrary } from './discovery.js';
import { localHints } from './running.js';

function fixture(ctx) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'litescape-discovery-'));
  ctx.after(() => fs.rmSync(root, { recursive: true, force: true }));
  return root;
}

function write(dir, file, data) {
  const target = path.join(dir, file);
  fs.mkdirSync(path.dirname(target), { recursive: true });
  fs.writeFileSync(target, typeof data === 'string' ? data : JSON.stringify(data));
}

function game(dir) {
  write(dir, 'options.txt', 'version:4325\nrenderDistance:12');
  fs.mkdirSync(path.join(dir, 'saves'), { recursive: true });
}

const search = (dir, limit) => searchLibrary(dir, 'Library', () => null, limit);

test('HMCL and PCL2 respect isolation, relocated roots and incompatible loaders', (ctx) => {
  const root = fixture(ctx);
  const home = path.join(root, '.hmcl');
  const base = path.join(root, '游戏');
  write(home, 'config/game-directories.json', { directories: [{ path: '游戏' }, {}, null] });
  write(home, 'config/user-game-directories.json', { directories: [{ path: base }] });
  assert.deepEqual(hmclLibraries(home), [base, base]);
  function version(name, loader) {
    const dir = path.join(base, 'versions', name);
    write(dir, `${name}.json`, { id: name, inheritsFrom: '1.21.11', libraries: [{ name: loader }] });
    return dir;
  }
  const fabric = 'net.fabricmc:fabric-loader:0.18.4';
  write(version('建造', fabric), 'PCL/Setup.ini', 'VersionArgumentIndieV2:True\r\n');
  write(version('合成', fabric), '.hmcl/config/instance-game-settings.json', {
    overrideProperties: ['runningDirectory'],
  });
  write(version('Forge', 'net.minecraftforge:forge:1'), 'hmclversion.cfg', { gameDirType: 1 });
  write(version('Shared', fabric), 'PCL/Setup.ini', 'VersionArgumentIndieV2:False');
  write(version('Broken', fabric), 'hmclversion.cfg', '{');
  const found = Object.fromEntries(search(base).map((i) => [i.name, i]));
  assert.equal(found.建造.launcher, 'PCL2');
  assert.equal(found.建造.mc, '1.21.11');
  assert.equal(found.合成.launcher, 'HMCL');
  assert.equal(found.合成.fabric, true);
  assert.equal(found.Forge.fabric, false);
  assert.equal(found.Forge.loader, 'Forge');
  assert.equal(found.Shared.dir, base);
  assert.equal(found.Broken, undefined);
});

test('ATLauncher and relocated GDLauncher Carbon use different game folders', (ctx) => {
  const root = fixture(ctx);
  const data = path.join(root, 'relocated');
  write(root, 'runtime_path_override', data);
  const library = gdLibrary(root);
  assert.equal(library, path.join(data, 'instances'));
  write(library, 'A/instance.json', { id: '26.3', launcher: { name: 'A', loaderVersion: { type: 'Fabric' } } });
  write(library, 'B/instance.json', {
    name: 'B',
    game_configuration: { version: { release: '1.21.11', modloaders: [{ type: 'quilt' }] } },
  });
  fs.mkdirSync(path.join(library, 'B', 'instance'));
  write(library, 'other/instance.json', { name: 'B' });
  const found = search(library).sort((a, b) => a.name.localeCompare(b.name));
  assert.deepEqual(
    found.map((i) => [i.launcher, i.mc, i.loader, i.fabric, i.dir]),
    [
      ['ATLauncher', '26.3', 'Fabric', true, path.join(library, 'A')],
      ['GDLauncher', '1.21.11', 'Quilt', false, path.join(library, 'B', 'instance')],
    ],
  );
});

test('bounded library search ignores generic folders, symlinks, saves, deep trees and damaged files', (ctx) => {
  const root = fixture(ctx);
  const one = path.join(root, 'portable', '.minecraft');
  game(one);
  fs.mkdirSync(path.join(one, '.fabric/remappedJars/minecraft-1.21.11-0.18.0'), { recursive: true });
  game(path.join(one, 'saves', 'Other'));
  game(path.join(root, 'a/b/c/d/e'));
  fs.symlinkSync(root, path.join(root, 'loop'), 'junction');
  write(root, 'false/mods/test.jar', 'not a mod');
  write(root, 'false/options.txt', 'brightness:blue');
  write(root, 'false/instance.json', '{');
  write(root, 'false/versions/name/name.json', { id: 'name', libraries: [] });
  assert.deepEqual(search(root, 1), []);
  assert.deepEqual(
    search(root).map((i) => [i.dir, i.mc, i.loader, i.fabric]),
    [[one, '1.21.11', 'Fabric', null]],
  );
});

test('running hints use cwd or native paths, discard unrelated output and fail quietly', (ctx) => {
  const root = fixture(ctx);
  for (const [pid, name] of [
    ['1', 'java'],
    ['2', 'other'],
  ]) {
    write(root, `${pid}/comm`, `${name}\n`);
    fs.symlinkSync(root, path.join(root, pid, 'cwd'), 'junction');
  }
  if (process.platform !== 'win32') {
    assert.deepEqual(localHints('linux', null, root).games, [root]);
    assert.deepEqual(
      localHints('darwin', (_, args) => {
        assert.ok(args.includes('cwd'));
        return 'p1\0\nfcwd\0n/Example Pack\0\n';
      }).games,
      ['/Example Pack'],
    );
  }
  const hints = localHints('win32', (_, args) => {
    assert.doesNotMatch(args.join(' '), /commandline|Win32_Process/i);
    return 'PCL=测试>D:\\游戏\\|Stale>relative\r\nD:\\Pack\\natives\\lwjgl.dll\r\nunknown';
  });
  assert.deepEqual(hints, { games: ['D:\\Pack'], pcl: ['D:\\游戏\\'] });
  assert.deepEqual(
    localHints('win32', () => {
      throw new Error('denied');
    }),
    { games: [], pcl: [] },
  );
});

test('concurrent requests share a scan, stay responsive and see changes on refocus', async (ctx) => {
  const { refresh } = await import('./scan-worker.js');
  const root = fixture(ctx);
  const request = { roots: { prism: [root] }, folders: [], mods: [], language: 'en' };
  for (let n = 0; n < 100; n++) {
    write(root, `instances/Pack-${n}/mmc-pack.json`, { components: [{ uid: 'net.minecraft', version: '1.21.11' }] });
  }
  const start = performance.now();
  let ticks = 0;
  const timer = setInterval(() => ticks++, 1);
  ctx.after(() => clearInterval(timer));
  const first = refresh(request);
  assert.equal(first, refresh(request));
  assert.equal((await first).length, 100);
  assert.ok(ticks > 0);
  const reload = performance.now();
  fs.rmSync(path.join(root, 'instances/Pack-0/mmc-pack.json'));
  assert.equal((await refresh(request)).length, 99);
  ctx.diagnostic(
    `100 profiles: cold ${Math.round(reload - start)}ms, refresh ${Math.round(performance.now() - reload)}ms`,
  );
});
