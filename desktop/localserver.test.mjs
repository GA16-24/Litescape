// Run with: node --test desktop/localserver.test.mjs
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import { zip } from '../web-dev/zip.mjs';
import { acceptEula, eulaAccepted, findJava, javaDirs, LocalServer, setupServer } from './localserver.js';

// The fake Java is a shell script
const skip = process.platform === 'win32';

/** A `java` that reports `major` and, when run, acts like a server that stops on "stop". */
function fakeJava(dir, major) {
  const bin = path.join(dir, 'bin', 'java');
  fs.mkdirSync(path.dirname(bin), { recursive: true });
  fs.writeFileSync(
    bin,
    `#!/bin/sh
if [ "$1" = -version ]; then echo 'openjdk version "${major}.0.1" 2025-10-21' >&2; exit 0; fi
echo "args $*"
echo '[Server thread/INFO]: Done (1.234s)! For help, type "help"'
while read line; do
  echo "got $line"
  [ "$line" = deaf ] && exec <&- && echo 'going down' && sleep 1
  [ "$line" = "litweb-farm run" ] && echo '[Server thread/INFO]: LITWEB-FARM {"id":"f1","state":"running","ticks":40}'
  [ "$line" = stop ] && exit 0
  [ "$line" = crash ] && exit 1
done
`,
  );
  fs.chmodSync(bin, 0o755);
  return bin;
}

const invokeDynamicMain = Buffer.from(
  'yv66vgAAAD0AHwoAAgADBwAEDAAFAAYBABBqYXZhL2xhbmcvT2JqZWN0AQAGPGluaXQ+AQADKClWEgAAAAgMAAkACg' +
    'EAF21ha2VDb25jYXRXaXRoQ29uc3RhbnRzAQAVKEkpTGphdmEvbGFuZy9TdHJpbmc7BwAMAQAlbmV0L2ZhYnJpY21j' +
    'L2luc3RhbGxlci9TZXJ2ZXJMYXVuY2hlcgEABENvZGUBAARtYWluAQAWKFtMamF2YS9sYW5nL1N0cmluZzspVgEAEE' +
    'Jvb3RzdHJhcE1ldGhvZHMIABIBAAZhcmdzPQEPBgAUCgAVABYHABcMAAkAGAEAJGphdmEvbGFuZy9pbnZva2UvU3Ry' +
    'aW5nQ29uY2F0RmFjdG9yeQEAmChMamF2YS9sYW5nL2ludm9rZS9NZXRob2RIYW5kbGVzJExvb2t1cDtMamF2YS9sYW' +
    '5nL1N0cmluZztMamF2YS9sYW5nL2ludm9rZS9NZXRob2RUeXBlO0xqYXZhL2xhbmcvU3RyaW5nO1tMamF2YS9sYW5n' +
    'L09iamVjdDspTGphdmEvbGFuZy9pbnZva2UvQ2FsbFNpdGU7AQAMSW5uZXJDbGFzc2VzBwAbAQAlamF2YS9sYW5nL2' +
    'ludm9rZS9NZXRob2RIYW5kbGVzJExvb2t1cAcAHQEAHmphdmEvbGFuZy9pbnZva2UvTWV0aG9kSGFuZGxlcwEABkxv' +
    'b2t1cAAhAAsAAgAAAAAAAgABAAUABgABAA0AAAARAAEAAQAAAAUqtwABsQAAAAAACQAOAA8AAQANAAAAFQABAAIAAA' +
    'AJKr66AAcAAEyxAAAAAAACABAAAAAIAAEAEwABABEAGQAAAAoAAQAaABwAHgAZ',
  'base64',
);
const entries = {
  'META-INF/MANIFEST.MF': Buffer.from('Manifest-Version: 1.0\r\nMain-Class: net.fabricmc.installer.ServerLauncher\r\n'),
  'net/fabricmc/installer/ServerLauncher.class': invokeDynamicMain,
  'install.properties': Buffer.from('fabric-loader-version=0.20.1\ngame-version=26.3'),
};
function launcherJar(files, stored) {
  const data = zip(files, stored);
  const count = Object.keys(files).length;
  data.writeUInt16LE(count, data.length - 14);
  data.writeUInt16LE(count, data.length - 12);
  return data;
}

const launcher = launcherJar(entries);
const litescape = zip({ 'fabric.mod.json': Buffer.from('{"id":"litweb","version":"1"}') });
const api = zip({ 'fabric.mod.json': Buffer.from('{"id":"fabric-api"}') });

function brokenArchives() {
  const damaged = launcherJar({ ...entries, 'extra.txt': Buffer.from('extra') });
  damaged[damaged.lastIndexOf('PK\x01\x02')] = 0;
  const invalidName = launcherJar({ ...entries, 'extra.txt': Buffer.from('extra') });
  invalidName[invalidName.indexOf('extra.txt')] = 0xff;
  invalidName[invalidName.lastIndexOf('extra.txt')] = 0xff;
  const invalidComment = Buffer.concat([launcher.subarray(0, -22), Buffer.from([0xff]), launcher.subarray(-22)]);
  invalidComment.writeUInt16LE(1, invalidComment.lastIndexOf('PK\x01\x02') + 32);
  invalidComment.writeUInt32LE(launcher.readUInt32LE(launcher.length - 10) + 1, invalidComment.length - 10);
  const badHeader = launcherJar({ ...entries, 'helper.class': Buffer.from('helper') });
  badHeader[badHeader.lastIndexOf('PK\x03\x04')] = 0;
  const badData = launcherJar({ ...entries, 'helper.class': Buffer.from('helper data') }, ['helper.class']);
  badData[badData.indexOf('helper data')] ^= 1;
  const encrypted = Buffer.from(launcher);
  encrypted[encrypted.indexOf('PK\x01\x02') + 8] |= 1;
  const missing = Buffer.from(launcher);
  missing.writeUInt16LE(4, missing.length - 12);
  const extra = Buffer.from([0x55, 0x54, 13, 0, 1, 0, 0, 0, 0]);
  const overrun = Buffer.concat([launcher.subarray(0, -22), extra, launcher.subarray(-22)]);
  overrun.writeUInt16LE(extra.length, overrun.lastIndexOf('PK\x01\x02') + 30);
  overrun.writeUInt32LE(launcher.readUInt32LE(launcher.length - 10) + extra.length, overrun.length - 10);
  const oversized = launcherJar(
    { ...entries, 'install.properties': Buffer.concat([entries['install.properties'], Buffer.alloc(1024 * 1024, 10)]) },
    ['install.properties'],
  );
  const misplaced = launcherJar({
    ...entries,
    'META-INF/MANIFEST.MF': Buffer.from(
      'Manifest-Version: 1.0\r\n\r\nName: helper.class\r\nMain-Class: net.fabricmc.installer.ServerLauncher\r\n',
    ),
  });
  const unterminated = launcherJar({
    ...entries,
    'META-INF/MANIFEST.MF': entries['META-INF/MANIFEST.MF'].subarray(0, -2),
  });
  const invalidHeader = launcherJar({
    ...entries,
    'META-INF/MANIFEST.MF': Buffer.from(
      'Manifest-Version=1.0\r\nMain-Class: net.fabricmc.installer.ServerLauncher\r\n',
    ),
  });
  const splitHeader = launcherJar({
    ...entries,
    'META-INF/MANIFEST.MF': Buffer.from(
      'Manifest-Version: 1.0\r\nMain-\r\n Class: net.fabricmc.installer.ServerLauncher\r\n',
    ),
  });
  const conflict = launcherJar({
    ...entries,
    'install.properties': Buffer.from('fabric-loader-version=0.20.1\ngame-version=26.3\ngame-version=26.2'),
  });
  const truncated = [11, invokeDynamicMain.length - 1].map((length) =>
    launcherJar({ ...entries, 'net/fabricmc/installer/ServerLauncher.class': invokeDynamicMain.subarray(0, length) }),
  );
  return [
    damaged,
    invalidName,
    invalidComment,
    badHeader,
    badData,
    encrypted,
    missing,
    overrun,
    oversized,
    misplaced,
    unterminated,
    invalidHeader,
    splitHeader,
    conflict,
    ...truncated,
  ];
}

function mockDownloads(t, downloads = {}) {
  const calls = [];
  t.mock.method(globalThis, 'fetch', async (url) => {
    calls.push(url);
    const json = (body) => new Response(JSON.stringify(body));
    if (url.endsWith('/server/jar')) return new Response(downloads.launcher ?? launcher);
    if (url.includes('/versions/loader/'))
      return json([
        { loader: { version: '0.21.0-beta', stable: false } },
        { loader: { version: '0.20.1', stable: true } },
      ]);
    if (url.endsWith('/versions/installer')) return json([{ version: '1.1.2', stable: true }]);
    if (url.startsWith('https://api.modrinth.com/')) {
      const sha512 = crypto.createHash('sha512').update(api).digest('hex');
      const file = {
        primary: true,
        url: 'https://cdn.modrinth.com/fapi.jar',
        filename: 'fabric-api.jar',
        hashes: { sha512 },
      };
      return json([{ files: [file] }]);
    }
    if (url === 'https://cdn.modrinth.com/fapi.jar') return new Response(downloads.api ?? api);
    return new Response('', { status: 404 });
  });
  return calls;
}

function fixture(t) {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'litescape-setup-'));
  t.after(() => fs.rmSync(tmp, { recursive: true, force: true }));
  const dir = path.join(tmp, 'server');
  fs.mkdirSync(path.join(dir, 'mods'), { recursive: true });
  const mod = { file: path.join(tmp, 'mod.jar'), mc: '~26.3' };
  fs.writeFileSync(mod.file, litescape);
  return { dir, mod, jar: path.join(dir, 'fabric-server-26.3.jar') };
}

test('a bad HTTP 200 launcher never reaches Java and the next Start retries', async (t) => {
  const { dir, mod, jar } = fixture(t);
  const downloads = {};
  const calls = mockDownloads(t, downloads);
  const server = new LocalServer(() => {});
  const corrupt = launcherJar(entries, ['install.properties']);
  corrupt[corrupt.indexOf('0.20.1')] ^= 1;
  for (const body of [
    '<html>Sign in</html>',
    '',
    launcher.subarray(0, -1),
    ...brokenArchives(),
    corrupt,
    api,
    launcherJar({ ...entries, 'install.properties': Buffer.from('game-version=26.2\nfabric-loader-version=0.20.1') }),
    launcherJar({ ...entries, 'net/fabricmc/installer/ServerLauncher.class': Buffer.alloc(0) }),
    launcherJar({ ...entries, 'net/fabricmc/installer/ServerLauncher.class': Buffer.from('cafebabe', 'hex') }),
  ]) {
    downloads.launcher = body;
    await assert.rejects(server.start(dir, mod, 'unused'), /Fabric server launcher/);
    assert.equal(server.state, 'stopped');
    assert.equal(server.starts, 0);
    assert.deepEqual(fs.readdirSync(dir), ['mods']);
  }
  downloads.launcher = launcher;
  assert.equal(await setupServer(dir, mod), jar);
  assert.deepEqual(fs.readFileSync(jar), launcher);
  calls.length = 0;
  await setupServer(dir, mod);
  assert.deepEqual(calls, [], 'works offline with a complete launcher and API');
  fs.writeFileSync(
    jar,
    launcherJar({
      ...entries,
      'META-INF/MANIFEST.MF': Buffer.from(
        'Manifest-Version: 1.0\r\nMain-Class: net.fabricmc.installer.\r\n ServerLauncher\r\n',
      ),
    }),
  );
  await setupServer(dir, mod);
  assert.deepEqual(calls, [], 'a continued header value is valid');
});

test('a corrupt launcher cache is repaired without replacing the matching API', async (t) => {
  const { dir, mod, jar } = fixture(t);
  const calls = mockDownloads(t);
  fs.writeFileSync(path.join(dir, 'mods', 'installed.jar'), api);
  const backup = path.join(dir, 'fabric-server-backup.jar');
  fs.writeFileSync(backup, 'keep');
  const badCaches = ['<html>Sign in</html>', launcher.subarray(0, -10), ...brokenArchives()];
  for (const bad of badCaches) {
    fs.writeFileSync(jar, bad);
    await setupServer(dir, mod);
    assert.ok(fs.readFileSync(jar).equals(launcher));
  }
  assert.equal(calls.filter((url) => url.endsWith('/server/jar')).length, badCaches.length);
  assert.equal(fs.readFileSync(backup, 'utf8'), 'keep');
  assert.ok(calls.every((url) => new URL(url).origin === 'https://meta.fabricmc.net'));
});

test('a failed Minecraft upgrade keeps the previous launcher and Fabric API together', async (t) => {
  const { dir, mod, jar } = fixture(t);
  const old = path.join(dir, 'fabric-server-26.2.jar');
  const oldApi = path.join(dir, 'mods', 'fabric-api.jar');
  const unrelated = path.join(dir, 'fabric-server-26.1.jar');
  fs.mkdirSync(unrelated);
  const previous = launcherJar({
    ...entries,
    'install.properties': Buffer.from('game-version=26.2\nfabric-loader-version=0.20.1'),
  });
  const installed = zip({ 'fabric.mod.json': Buffer.from('{"id":"fabric-api","version":"old"}') });
  fs.writeFileSync(old, previous);
  fs.writeFileSync(oldApi, installed);
  const downloads = { launcher: '<html>Sign in</html>', api: 'truncated' };
  const calls = mockDownloads(t, downloads);
  for (const error of [/Fabric server launcher/, /checksum/]) {
    await assert.rejects(setupServer(dir, mod), error);
    assert.deepEqual(fs.readFileSync(old), previous);
    assert.deepEqual(fs.readFileSync(oldApi), installed);
    assert.ok(!fs.existsSync(jar));
    downloads.launcher = launcher;
  }
  calls.length = 0;
  assert.equal(await setupServer(dir, { ...mod, mc: '~26.2' }), old);
  assert.deepEqual(calls, []);
  downloads.api = api;
  const write = fs.writeFileSync;
  const settings = t.mock.method(fs, 'writeFileSync', (file, ...args) => {
    if (file === path.join(dir, 'server.properties')) throw new Error('settings locked');
    write(file, ...args);
  });
  await assert.rejects(setupServer(dir, mod), /settings locked/);
  settings.mock.restore();
  assert.deepEqual(fs.readFileSync(old), previous);
  assert.deepEqual(fs.readFileSync(oldApi), installed);
  assert.ok(!fs.existsSync(jar));
  const rename = fs.renameSync;
  const promotion = t.mock.method(fs, 'renameSync', (from, to) => {
    if (to === jar) throw new Error('launcher locked');
    rename(from, to);
  });
  await assert.rejects(setupServer(dir, mod), /launcher locked/);
  promotion.mock.restore();
  const oldMod = path.join(dir, 'mods', 'litescape-old.jar');
  const bundled = zip({ 'fabric.mod.json': Buffer.from('{"id":"litweb","version":"old"}') });
  fs.writeFileSync(oldMod, bundled);
  const copy = fs.copyFileSync;
  const modPromotion = t.mock.method(fs, 'copyFileSync', (from, to, flags) => {
    if (from.endsWith('mod.jar.part')) throw new Error('mod locked');
    copy(from, to, flags);
  });
  await assert.rejects(setupServer(dir, mod), /mod locked/);
  await assert.rejects(setupServer(dir, { ...mod, mc: '~26.2' }), /mod locked/);
  modPromotion.mock.restore();
  assert.deepEqual(fs.readFileSync(oldMod), bundled);
  await assert.rejects(setupServer(dir, { ...mod, file: path.join(dir, 'missing.jar') }), /ENOENT/);
  assert.ok(!fs.existsSync(jar));
  assert.deepEqual(fs.readFileSync(old), previous);
  assert.deepEqual(fs.readFileSync(oldApi), installed);
  assert.ok(!fs.readdirSync(dir).some((name) => name.startsWith('.fabric-')));
  await setupServer(dir, mod);
  assert.ok(!fs.existsSync(old));
  assert.ok(!fs.existsSync(oldMod));
  assert.ok(fs.statSync(unrelated).isDirectory());
  assert.deepEqual(fs.readFileSync(oldApi), api);
});

test('findJava picks the newest Java that is new enough', { skip }, async () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'litescape-java-'));
  fakeJava(path.join(tmp, 'runtime', 'java-runtime-gamma', 'jre'), 21);
  // Newer than any real Java, so a Java on the PATH can't win.
  const want = fakeJava(path.join(tmp, 'runtime', 'java-runtime-epsilon', 'jre'), 90);
  assert.deepEqual(await findJava([path.join(tmp, 'runtime'), path.join(tmp, 'missing')], 25), {
    bin: want,
    major: 90,
  });
  assert.equal((await findJava([path.join(tmp, 'runtime', 'java-runtime-gamma')], 99))?.bin, undefined);
});

test('findJava considers per-user macOS JDKs alongside launcher runtimes', { skip }, async (t) => {
  const home = fs.mkdtempSync(path.join(os.tmpdir(), 'litescape-jdks-'));
  t.after(() => fs.rmSync(home, { recursive: true }));
  t.mock.property(process, 'platform', 'darwin');
  const previousPath = process.env.PATH;
  process.env.PATH = home;
  t.after(() => {
    process.env.PATH = previousPath;
  });
  const roots = { vanilla: [home], prism: [], modrinth: [], curseforge: [] };
  const find = () => findJava(javaDirs(roots, {}, home, []), 25);
  const jdks = path.join(home, 'Library', 'Java', 'JavaVirtualMachines');
  fakeJava(path.join(jdks, 'jdk-21.jdk', 'Contents', 'Home'), 21);
  assert.equal(await find(), null);
  const user = fakeJava(path.join(jdks, 'jdk-25.jdk', 'Contents', 'Home'), 25);
  assert.deepEqual(await find(), { bin: user, major: 25 });
  const launcher = fakeJava(path.join(home, 'runtime', 'jre'), 26);
  assert.deepEqual(await find(), { bin: launcher, major: 26 });
});

test('findJava finds Java from Homebrew, SDKMAN, asdf and mise without their PATH', { skip }, async () => {
  // Like an app opened from the Dock: no JAVA_HOME, and the managers' bin folders aren't on the PATH
  const home = fs.mkdtempSync(path.join(os.tmpdir(), 'litescape-home-'));
  const brew = path.join(home, 'brew');
  const roots = { vanilla: [], prism: [], modrinth: [], curseforge: [] };
  // Another formula's java must not count: only the openjdk kegs are scanned
  fakeJava(path.join(brew, 'Cellar', 'other', '1'), 99);
  fakeJava(path.join(brew, 'Cellar', 'openjdk@25', '25.0.1'), 90);
  fs.mkdirSync(path.join(brew, 'opt'));
  fs.symlinkSync('../Cellar/other/1', path.join(brew, 'opt', 'other'));
  fs.symlinkSync('../Cellar/openjdk@25/25.0.1', path.join(brew, 'opt', 'openjdk@25'));
  const find = () => findJava(javaDirs(roots, {}, home, [brew]), 25);
  assert.deepEqual(await find(), { bin: path.join(brew, 'opt', 'openjdk@25', 'bin', 'java'), major: 90 });
  for (const [dir, major] of [
    ['.sdkman/candidates/java/25.0.1-tem', 91],
    ['.asdf/installs/java/temurin-25.0.1', 92],
    ['.local/share/mise/installs/java/25.0.1', 93],
  ]) {
    const bin = fakeJava(path.join(home, dir), major);
    assert.deepEqual(await find(), { bin, major });
  }
  const xdg = fakeJava(path.join(home, 'xdg', 'mise', 'installs', 'java', '25.0.2'), 94);
  assert.deepEqual(await findJava(javaDirs(roots, { XDG_DATA_HOME: path.join(home, 'xdg') }, home, [brew]), 25), {
    bin: xdg,
    major: 94,
  });
});

test('odd server output and a command sent as it goes down leave the app running', {
  skip,
  timeout: 20000,
}, async (t) => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'litescape-server-'));
  t.after(() => fs.rmSync(tmp, { recursive: true }));
  fs.writeFileSync(path.join(tmp, 'mod.jar'), litescape);
  mockDownloads(t);
  const server = new LocalServer(() => {});
  await server.start(path.join(tmp, 'server'), { file: path.join(tmp, 'mod.jar'), mc: '~26.3' }, fakeJava(tmp, 25));
  await server.whenRunning();
  const logged = async (text) => {
    while (!server.log.some((l) => l.includes(text))) await new Promise((r) => setTimeout(r, 10));
  };
  server.send('say LITWEB-LOAD {oops}');
  await logged('got say LITWEB-LOAD {oops}');
  assert.equal(server.load, null);
  server.send('deaf');
  await logged('going down');
  server.send('time set day'); // its input is closed: EPIPE
  await server.stop();
  assert.equal(server.state, 'stopped');
});

test('sets up the server, runs commands and stops', { skip }, async (t) => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'litescape-server-'));
  const dir = path.join(tmp, 'server');
  const modJar = path.join(tmp, 'litescape-0.3.0.jar');
  fs.writeFileSync(modJar, litescape);
  const mod = { file: modJar, version: '0.3.0', mc: '~26.3' };
  const calls = mockDownloads(t);
  // An old version's launcher goes when Minecraft changes
  fs.mkdirSync(path.join(dir, 'mods'), { recursive: true });
  fs.writeFileSync(path.join(dir, 'fabric-server-26.2.jar'), 'old');

  assert.equal(eulaAccepted(dir), false);
  acceptEula(dir);
  assert.equal(eulaAccepted(dir), true);
  const jar = await setupServer(dir, mod);
  assert.equal(path.basename(jar), 'fabric-server-26.3.jar');
  assert.ok(calls.includes('https://meta.fabricmc.net/v2/versions/loader/26.3/0.20.1/1.1.2/server/jar'));
  assert.ok(!fs.existsSync(path.join(dir, 'fabric-server-26.2.jar')));
  assert.deepEqual(fs.readdirSync(path.join(dir, 'mods')).sort(), ['fabric-api.jar', 'litescape-0.3.0.jar']);
  assert.ok(!calls.some((u) => /malilib|litematica/.test(u)), 'client-only mods stay off the server');
  const props = fs.readFileSync(path.join(dir, 'server.properties'), 'utf8');
  assert.match(props, /^server-ip=127\.0\.0\.1$/m);
  assert.match(props, /^level-type=minecraft\\:flat$/m, 'an empty world, so tests count only the farm');
  assert.match(props, /^pause-when-empty-seconds=0$/m, 'keeps ticking with nobody online');
  // The launcher isn't fetched again; the player's own settings stay, apart from the two the app needs
  fs.writeFileSync(path.join(dir, 'server.properties'), 'motd=mine\nserver-ip=0.0.0.0\n');
  calls.length = 0;
  await setupServer(dir, mod);
  assert.ok(!calls.some((u) => u.endsWith('/server/jar')));
  assert.equal(
    fs.readFileSync(path.join(dir, 'server.properties'), 'utf8'),
    'motd=mine\nserver-ip=127.0.0.1\npause-when-empty-seconds=0\n',
  );

  const states = [];
  const farms = [];
  const server = new LocalServer((m) => (m.state && states.push(m.state)) || (m.farm && farms.push(m.farm)));
  const farmEvents = [];
  server.on('farm', (f) => farmEvents.push(f));
  const running = new Promise((resolve) => {
    const tick = setInterval(() => server.state === 'running' && resolve(clearInterval(tick)), 10);
  });
  await server.start(dir, mod, fakeJava(tmp, 25));
  await running;
  await server.whenRunning();
  assert.ok(
    server.log.includes(
      `args -Xmx2G -Dlitweb.farmServer=true -Dlitweb.appPid=${process.pid} -jar fabric-server-26.3.jar nogui`,
    ),
  );
  server.send('litweb-farm run');
  await new Promise((r) => setTimeout(r, 200));
  assert.deepEqual(farms, [{ id: 'f1', state: 'running', ticks: 40 }]);
  assert.deepEqual(farmEvents, farms, 'the Farm Test window hears the same reports');
  assert.ok(!server.log.some((l) => l.includes('LITWEB-FARM')), 'reports stay out of the log');
  server.send('/time set day\nstop');
  await server.stop();
  assert.ok(server.log.includes('got time set day stop'), 'a command stays on one line');
  assert.deepEqual(states, ['installing', 'starting', 'running', 'stopping', 'stopped']);
  assert.equal(server.running, false);
  await assert.rejects(server.whenRunning(), /stopped/);

  let crashes = 0;
  server.on('crashed', () => crashes++);
  await server.start(dir, mod, fakeJava(tmp, 25));
  await server.whenRunning();
  await server.stop();
  assert.equal(crashes, 0, 'it was told to stop');
  await server.start(dir, mod, fakeJava(tmp, 25));
  await server.whenRunning();
  const crashed = new Promise((resolve) => server.once('crashed', resolve));
  server.send('crash');
  await crashed;
  assert.equal(server.state, 'stopped');
});
