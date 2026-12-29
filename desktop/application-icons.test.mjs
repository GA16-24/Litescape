import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import { applicationIcons } from './application-icons.js';

async function fixture(ctx) {
  const root = await fs.realpath(await fs.mkdtemp(path.join(os.tmpdir(), 'app-icons-')));
  ctx.after(() => fs.rm(root, { recursive: true, force: true }));
  const write = async (file, bytes) => {
    await fs.mkdir(path.dirname(file), { recursive: true });
    await fs.writeFile(file, bytes, { mode: 0o755 });
  };
  return { root, write };
}

const encoded = (data) => Buffer.from(data).toString('base64');
const nativeImage = {
  createFromBuffer(data) {
    return {
      isEmpty: () => !data.length,
      resize(size) {
        assert.deepEqual(size, { width: 32, height: 32 });
        return { toPNG: () => data };
      },
    };
  },
};

async function macFixture(ctx) {
  const { root, write } = await fixture(ctx);
  const make = async (folder, name, image) => {
    const contents = path.join(root, folder, 'Contents');
    const plist = path.join(contents, 'Info.plist');
    const file = path.join(contents, 'Resources', 'tile.icns');
    const executable = path.join(contents, 'MacOS', 'start');
    const info = {
      CFBundlePackageType: 'APPL',
      CFBundleIdentifier: 'org.example.unknown',
      CFBundleName: name,
      CFBundleExecutable: 'start',
      CFBundleIconFile: 'tile',
    };
    await write(plist, JSON.stringify(info));
    await write(executable, 'never run');
    await write(file, image);
    return { plist, file, info, executable };
  };
  const conversions = [];
  const command = async (tool, args) => {
    if (tool === '/usr/bin/plutil') return { stdout: await fs.readFile(args.at(-1), 'utf8') };
    assert.equal(tool, '/usr/bin/sips');
    conversions.push(args.at(-3));
    await fs.copyFile(args.at(-3), args.at(-1));
  };
  const resolve = applicationIcons({ nativeImage }, { platform: 'darwin', roots: [root], command });
  return { make, write, resolve, conversions };
}

test('unfamiliar bundle and executable names use metadata, without a protocol or inventory disclosure', async (ctx) => {
  const { make, resolve, conversions } = await macFixture(ctx);
  const one = await make('Unexpected Name.app', 'Sundial Studio', 'day');
  await make('Unrelated.app', 'Other', 'night');
  const result = await resolve(['Sundial Studio', 'Sundial Studio', 'Unexpected Name', one.file, 'missing']);
  assert.deepEqual(result, { 'Sundial Studio': encoded('day') });
  assert.deepEqual(conversions, [one.file]);
  await make('Another.app', 'SundialStudio', 'duplicate');
  assert.deepEqual(await resolve(['Sundial Studio']), {});
  assert.equal(conversions.length, 1);
});

test('cached icons follow metadata, executable, resource, uninstall and reinstall changes', async (ctx) => {
  const { make, write, resolve, conversions } = await macFixture(ctx);
  const { file, info, plist, executable } = await make('Unknown.app', 'Mixer', 'first');
  const first = { Mixer: encoded('first') };
  assert.deepEqual(await resolve(['Mixer']), first);
  assert.deepEqual(await resolve(['Mixer']), first);
  assert.equal(conversions.length, 1);
  await write(file, 'second');
  assert.deepEqual(await resolve(['Mixer']), { Mixer: encoded('second') });
  await write(executable, 'updated executable');
  await resolve(['Mixer']);
  assert.equal(conversions.length, 3);
  await write(path.join(path.dirname(file), 'other.icns'), 'third');
  await write(plist, JSON.stringify({ ...info, CFBundleName: 'Renamed', CFBundleIconFile: 'other.icns' }));
  assert.deepEqual(await resolve(['Mixer', 'Renamed']), { Renamed: encoded('third') });
  await fs.rm(executable);
  assert.deepEqual(await resolve(['Renamed']), {});
  await fs.rm(path.dirname(plist), { recursive: true });
  assert.deepEqual(await resolve(['Renamed']), {});
  await make('Unknown.app', 'Mixer', 'fresh');
  assert.deepEqual(await resolve(['Mixer']), { Mixer: encoded('fresh') });
});

test('malformed bundle fields, redirected icons and excessive image data fall back independently', async (ctx) => {
  const { make, write, resolve, conversions } = await macFixture(ctx);
  const { plist, info, file } = await make('Unsafe.app', 'Unsafe', 'bad');
  await make('Good.app', 'Good', 'ok');
  const check = async () => assert.deepEqual(await resolve(['Good', 'Unsafe']), { Good: encoded('ok') });
  for (const override of [
    { CFBundleExecutable: '../start' },
    { CFBundleIconFile: '../../outside' },
    { CFBundleIdentifier: '' },
    { CFBundlePackageType: 'FMWK' },
  ]) {
    await write(plist, JSON.stringify({ ...info, ...override }));
    await check();
  }
  assert.equal(conversions.length, 1);
  await write(plist, JSON.stringify(info));
  await write(file, Buffer.alloc(16385));
  await check();
  await fs.rm(file);
  await check();
  if (process.platform !== 'win32') {
    await fs.symlink(plist, file);
    await check();
    assert.equal(conversions.length, 2);
  }
});

test('Windows registry fixtures accept only an unambiguous local application executable', async () => {
  const env = {
    SystemRoot: 'C:\\Windows',
    ProgramFiles: 'C:\\Program Files',
    LOCALAPPDATA: 'C:\\Users\\Demo\\AppData\\Local',
  };
  const file = 'C:\\Program Files\\Tools\\DayLight.exe';
  let records,
    version = 1;
  const reads = [];
  const resolve = applicationIcons(
    {
      app: {
        getFileIcon: async (file) => {
          reads.push(file);
          return nativeImage.createFromBuffer(Buffer.from(`icon${version}`));
        },
      },
    },
    {
      platform: 'win32',
      env,
      command: async (tool, args) => {
        assert.equal(tool, 'C:\\Windows\\System32\\WindowsPowerShell\\v1.0\\powershell.exe');
        assert(!args.join(' ').includes('DayLight'));
        return { stdout: JSON.stringify(records) };
      },
      inspectExecutable: async (path) => (path === file && version ? { file, version } : null),
    },
  );
  const record = (DisplayIcon) => ({ DisplayName: 'Day Light', DisplayIcon });
  const icons = () => resolve(['Day Light', 'Somewhere']);
  records = [record(`"${file}",0`)];
  assert.deepEqual(await icons(), { 'Day Light': encoded('icon1') });
  await icons();
  assert.deepEqual(reads, [file]);
  version++;
  assert.deepEqual(await icons(), { 'Day Light': encoded('icon2') });
  records.push(record('C:\\Program Files\\Other\\DayLight.exe'));
  assert.deepEqual(await icons(), {});
  for (const wrong of [
    '\\\\server\\folder\\DayLight.exe',
    'C:\\Downloads\\DayLight.exe',
    `${file} --open`,
    'C:\\Program Files\\..\\DayLight.exe',
    'C:\\Program Files\\Tools\\wrong.exe',
  ]) {
    records = [record(wrong)];
    assert.deepEqual(await icons(), {});
  }
  records = [record(file)];
  version = 0;
  assert.deepEqual(await icons(), {});
  assert.deepEqual(reads, [file, file]);
});

test('Linux desktop entries select the current theme, hicolor and pixmaps without running Exec', async (ctx) => {
  const { root, write } = await fixture(ctx);
  const data = path.join(root, 'share');
  const bin = path.join(root, 'bin');
  const desktop = path.join(data, 'applications', 'org.example.Painter.desktop');
  const program = path.join(bin, 'painter');
  await write(program, 'not a command');
  const settings = path.join(root, 'gtk-3.0', 'settings.ini');
  const entry = '[Desktop Entry]\nType=Application\nName=Paint Box\nExec=painter %U\nIcon=palette\n';
  await write(desktop, `${entry}[Desktop Action Open]\nIcon=other\n`);
  const theme = (name) => path.join(data, 'icons', name, '32x32', 'apps', 'palette.png');
  await write(theme('hicolor'), 'base');
  await write(theme('Ocean'), 'ocean');
  await write(path.join(data, 'pixmaps', 'palette.png'), 'last');
  const resolve = applicationIcons(
    { nativeImage },
    { platform: 'linux', roots: [data], bins: [bin], env: { XDG_CONFIG_HOME: root } },
  );
  const check = async (name) =>
    assert.deepEqual(await resolve(['Paint Box']), name ? { 'Paint Box': encoded(name) } : {});
  await check('base');
  await write(settings, '[Settings]\ngtk-icon-theme-name=Ocean\n');
  await check('ocean');
  await write(theme('Ocean'), 'wave');
  await check('wave');
  await fs.rm(theme('Ocean'));
  await fs.rm(theme('hicolor'));
  await check('last');
  await write(desktop, `${entry}Hidden=true\n`);
  await check();
  await write(desktop, entry.replace('Icon=palette', 'Icon=../../other'));
  await check();
  await write(desktop, entry.replace('Icon=palette', `Icon=${path.join(root, 'outside.png')}`));
  await check();
  await write(desktop, entry);
  await fs.rm(program);
  await check();
});

test('the image cache stays bounded across repeated resource replacements', async (ctx) => {
  const { make, write, resolve, conversions } = await macFixture(ctx);
  await make('First.app', 'First', 'initial');
  const { file } = await make('Second.app', 'Second', 'other');
  await resolve(['First']);
  for (let i = 1; i <= 64; i++) {
    await write(file, 'x'.repeat(i));
    assert.deepEqual(await resolve(['Second']), { Second: encoded('x'.repeat(i)) });
  }
  await resolve(['First']);
  assert.equal(conversions.length, 66);
});

test('an unavailable OS provider leaves the resolver usable on the next request', async () => {
  let calls = 0;
  const resolve = applicationIcons(
    { nativeImage },
    {
      platform: 'win32',
      env: { SystemRoot: 'C:\\Windows' },
      command: async () => {
        calls++;
        throw new Error('unavailable');
      },
    },
  );
  assert.deepEqual(await resolve(['../untrusted']), {});
  assert.equal(calls, 0);
  assert.deepEqual(await Promise.all([resolve(['Example']), resolve(['Other'])]), [{}, {}]);
  assert.equal(calls, 1);
  assert.deepEqual(await resolve(['Example']), {});
  assert.equal(calls, 2);
});
