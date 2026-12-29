import assert from 'node:assert/strict';
import { test } from 'node:test';
import { launcherIcons } from './launcher-icons.js';

const env = { ProgramFiles: 'C:\\Program Files', LOCALAPPDATA: 'C:\\Users\\Demo\\AppData\\Local' };
const executable = { isFile: () => true, mode: 0o755, size: 1000 };
const directory = { isDirectory: () => true };
const icon = {
  isEmpty: () => false,
  resize(size) {
    assert.deepEqual(size, { width: 32, height: 32 });
    return { toPNG: () => Buffer.from([1, 2, 3]) };
  },
};
const label = 'Modrinth App';
const mac = { name: label, path: '/Applications/Modrinth App.app', icon };

function system(platform, ...files) {
  const seen = [];
  return {
    platform,
    env,
    seen,
    stat: async (path) => {
      seen.push(path);
      if (files.includes(path)) return executable;
      if (files.some((file) => file.startsWith(path + (platform === 'win32' ? '\\' : '/')))) return directory;
      throw Object.assign(new Error('Absent'), { code: 'ENOENT' });
    },
  };
}

test('OS handlers must match the launcher, installation and platform, with one PNG per label', async () => {
  for (const [platform, info, file] of [
    ['darwin', mac, '/Applications/Modrinth App.app/Contents/MacOS/Modrinth App'],
    ['win32', { name: label, path: 'C:\\Users\\Demo\\AppData\\Local\\Programs\\Modrinth App\\Modrinth App.exe', icon }],
    ['linux', { name: label, path: '/usr/bin/ModrinthApp', icon }],
  ]) {
    const calls = [];
    const app = {
      getApplicationInfoForProtocol(url) {
        calls.push(url);
        return info;
      },
    };
    const result = await launcherIcons(
      [label, label, 'Folder', '/tmp/evil.exe', 'toString'],
      app,
      system(platform, file ?? info.path),
    );
    assert.deepEqual(calls, ['modrinth://']);
    assert.deepEqual(result, { [label]: 'AQID' });
  }
});

test('Prism handling two protocols supplies only its own icon', async () => {
  const info = { name: 'Prism Launcher', path: '/usr/bin/prismlauncher', icon };
  const calls = [];
  const app = {
    getApplicationInfoForProtocol(url) {
      calls.push(url);
      return info;
    },
  };
  assert.deepEqual(await launcherIcons([label, info.name], app, system('linux', info.path)), {
    'Prism Launcher': 'AQID',
  });
  assert.deepEqual(calls, ['modrinth://', 'prismlauncher://']);
});

test('a different default handler, lookalike installation or remote path cannot supply the launcher icon', async () => {
  for (const [platform, info] of [
    ['darwin', { ...mac, name: 'Prism Launcher', path: '/Applications/PrismLauncher.app' }],
    ['darwin', { ...mac, name: 'GDLauncher' }],
    ['darwin', { ...mac, path: '/Applications/Other.app' }],
    ['darwin', { ...mac, path: '/Volumes/Media/Modrinth App.app' }],
    ['win32', { ...mac, path: '\\\\remote\\share\\Modrinth App.exe' }],
    ['win32', { ...mac, path: 'C:\\Downloads\\Modrinth App.exe' }],
    ['linux', { ...mac, path: '/usr/bin/flatpak' }],
    ['linux', { ...mac, path: '/tmp/ModrinthApp' }],
  ]) {
    const os = system(platform, info.path);
    assert.deepEqual(await launcherIcons([label], { getApplicationInfoForProtocol: () => info }, os), {});
    assert.deepEqual(os.seen, []);
  }
});

test('no registration, stale install, symlink, empty or oversized icon keeps the fallback', async () => {
  const ok = system('linux', '/usr/bin/ModrinthApp');
  const linux = { ...mac, path: '/usr/bin/ModrinthApp' };
  for (const [info, os] of [
    [null, ok],
    [linux, system('linux')],
    [linux, { ...ok, stat: async () => ({ isDirectory: () => false }) }],
    [{ ...linux, icon: { isEmpty: () => true } }, ok],
    [{ ...linux, icon: { ...icon, resize: () => ({ toPNG: () => Buffer.alloc(16385) }) } }, ok],
  ]) {
    const app = {
      getApplicationInfoForProtocol() {
        if (!info) throw new Error('Unavailable');
        return info;
      },
    };
    assert.deepEqual(await launcherIcons([label], app, os), {});
  }
});

test('a failed lookup leaves other launchers usable and two Program Files installations are ambiguous', async () => {
  const paths = [];
  const app = {
    getApplicationInfoForProtocol() {
      throw new Error('Not registered');
    },
    getFileIcon(path) {
      paths.push(path);
      return icon;
    },
  };
  const os = system('darwin', '/Applications/Minecraft.app/Contents/MacOS/launcher');
  assert.deepEqual(await launcherIcons([label, 'Minecraft Launcher', 'HMCL', 'PCL2'], app, os), {
    'Minecraft Launcher': 'AQID',
  });
  assert.deepEqual(paths, ['/Applications/Minecraft.app']);
  const win = system('win32', 'C:\\Program Files\\PolyMC\\polymc.exe', 'C:\\Program Files (x86)\\PolyMC\\polymc.exe');
  win.env = { ...env, 'ProgramFiles(x86)': 'C:\\Program Files (x86)' };
  assert.deepEqual(await launcherIcons(['PolyMC'], app, win), {});
  assert.equal(paths.length, 1);
  const single = system('win32', 'C:\\Program Files\\PolyMC\\polymc.exe');
  single.env = win.env;
  assert.deepEqual(await launcherIcons(['PolyMC'], app, single), { PolyMC: 'AQID' });
  assert.equal(paths[1], 'C:\\Program Files\\PolyMC\\polymc.exe');
});
