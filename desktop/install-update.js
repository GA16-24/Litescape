import { execFile } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { promisify } from 'node:util';
import { subdirs } from './discovery.js';
import { asset, filename, metadata, verify } from './release.js';

export const PREVIOUS = 'Litescape (previous).app';
const executeFile = promisify(execFile);
const run = (file, args, options) => executeFile(file, args, { timeout: 60000, killSignal: 'SIGKILL', ...options });

// Current Homebrew moves the image to a configurable directory and links back from its versioned Caskroom.
function managedImage(target, env) {
  if (target.includes('/Caskroom/litescape/')) return true;
  if (path.basename(target) !== 'Litescape.AppImage') return false;
  const prefixes = [env.HOMEBREW_PREFIX, '/home/linuxbrew/.linuxbrew', env.HOME && path.join(env.HOME, '.linuxbrew')];
  for (const prefix of prefixes) {
    if (!prefix || !path.isAbsolute(prefix)) continue;
    for (const dir of subdirs(path.join(prefix, 'Caskroom', 'litescape'))) {
      const source = filename(path.basename(dir), 'AppImage', process.arch);
      if (!source) continue;
      const link = path.join(dir, source);
      if (fs.lstatSync(link, { throwIfNoEntry: false })?.isSymbolicLink() && fs.realpathSync(link) === target)
        return true;
    }
  }
  return false;
}

export async function distribution(platform, exe, env, execute = run) {
  if (platform === 'win32') return path.win32.basename(exe) === 'Litescape.exe' ? { kind: 'exe' } : null;
  if (platform === 'darwin') {
    const target = path.resolve(exe, '../../..');
    if (
      path.basename(target) === 'Litescape.app' &&
      exe === path.join(target, 'Contents/MacOS/Litescape') &&
      !target.startsWith('/Volumes/') &&
      !target.includes('/AppTranslocation/') &&
      fs.realpathSync(exe) === exe
    )
      return { kind: 'dmg', target };
  }
  if (platform === 'linux') {
    const target = env.APPIMAGE;
    if (target) {
      if (managedImage(target, env)) return { kind: 'brew' };
      // A custom prefix may not be visible to a desktop launch. Reserve the cask's fixed target name.
      if (path.basename(target) === 'Litescape.AppImage') return null;
      if (
        path.isAbsolute(target) &&
        target.endsWith('.AppImage') &&
        env.APPDIR &&
        path.dirname(exe) === env.APPDIR &&
        fs.realpathSync(target) === target &&
        fs.statSync(target).uid === process.getuid()
      )
        return { kind: 'AppImage', target };
      return null;
    }
    for (const [kind, cmd, args] of [
      ['deb', '/usr/bin/dpkg-query', ['-S', exe]],
      ['rpm', '/usr/bin/rpm', ['-qf', '--queryformat', '%{NAME}', exe]],
    ]) {
      try {
        const { stdout } = await execute(cmd, args, { timeout: 5000 });
        if (kind === 'deb' ? stdout.trim() === `litescape: ${exe}` : stdout.trim() === 'litescape') return { kind };
      } catch {}
    }
  }
  return null;
}

const plist = async (app, key) =>
  (await run('/usr/bin/plutil', ['-extract', key, 'raw', path.join(app, 'Contents/Info.plist')])).stdout.trim();

async function checkBundle(bundle, version) {
  if (
    !fs.lstatSync(bundle).isDirectory() ||
    (await plist(bundle, 'CFBundleIdentifier')) !== 'dev.ga16.litescape' ||
    (await plist(bundle, 'CFBundleShortVersionString')) !== version ||
    (await plist(bundle, 'CFBundleExecutable')) !== 'Litescape'
  )
    throw new Error('Unexpected application');
}

// Preserve Gatekeeper on both the disk image and the copy opened by Launch Services.
async function quarantine(file) {
  await run('/usr/bin/xattr', [
    '-w',
    'com.apple.quarantine',
    `0081;${Math.floor(Date.now() / 1000).toString(16)};Litescape;`,
    file,
  ]);
}

async function unpack(file, next, version, signal) {
  await quarantine(file);
  const mount = path.join(path.dirname(file), 'volume');
  try {
    await run('/usr/bin/hdiutil', ['attach', '-readonly', '-nobrowse', '-noautoopen', '-mountpoint', mount, file]);
    const source = path.join(mount, 'Litescape.app');
    signal.throwIfAborted();
    await checkBundle(source, version);
    await run('/usr/bin/ditto', [source, next], { signal, timeout: 120000 });
  } finally {
    if (fs.existsSync(mount)) await run('/usr/bin/hdiutil', ['detach', mount]);
  }
  await checkBundle(next, version);
  await quarantine(next);
}

export async function replaceBundle(target, next, launch) {
  const previous = path.join(path.dirname(next), PREVIOUS);
  fs.renameSync(target, previous);
  try {
    fs.renameSync(next, target);
    try {
      await launch(target);
    } catch (e) {
      fs.renameSync(target, next);
      throw e;
    }
  } catch (e) {
    fs.renameSync(previous, target);
    throw e;
  }
}

// APPIMAGE comes from the environment. Only replace a regular file matching our published running version.
async function checkImage(target, current, signal) {
  const repo = 'GA16-24/Litescape';
  const release = await metadata(
    `https://api.github.com/repos/${repo}/releases/tags/v${current}`,
    AbortSignal.any([signal, AbortSignal.timeout(30000)]),
  );
  await verify(target, asset(release, repo, current, filename(current, 'AppImage', process.arch)), signal, () => {});
}

// Electron only starts the replacement after exit. Keep a runnable fallback even if the new build never starts.
export function replaceImage(target, file, current, app) {
  const backup = path.join(
    path.dirname(target),
    `Litescape-${current}-backup-${path.basename(path.dirname(file)).slice(-6)}.AppImage`,
  );
  fs.linkSync(target, backup);
  try {
    fs.renameSync(file, target);
  } catch (e) {
    fs.unlinkSync(backup);
    throw e;
  }
  try {
    app.relaunch({ execPath: target, args: [] });
  } catch (e) {
    fs.renameSync(backup, target);
    throw e;
  }
  return backup;
}

async function signature(next) {
  await run('/usr/bin/codesign', ['--verify', '--deep', '--strict', next]);
  const { stderr } = await run('/usr/bin/codesign', ['-dvvv', next]);
  const hash = /^CDHash=([0-9a-f]{40})$/m.exec(stderr)?.[1];
  if (!hash) throw new Error('Missing code signature');
  return hash;
}

export async function install(staged, signal, app, shell, commit) {
  const { kind, target, file, current, version } = staged;
  const dir = path.dirname(file);
  if (kind === 'dmg') {
    const next = path.join(dir, 'Litescape.app');
    if (!staged.signature) {
      await unpack(file, next, version, signal);
      staged.signature = await signature(next);
    } else if ((await signature(next)) !== staged.signature) throw new Error('Changed bundle');
    signal.throwIfAborted();
    const result = await activateMac(target, next, current, staged.signature, app, commit, signal);
    if (result) return result;
    // Launch Services accepted the request, but the app might still fail during startup.
    try {
      fs.unlinkSync(file);
      await shell.trashItem(path.join(dir, PREVIOUS));
    } catch {
      return;
    }
  } else if (kind === 'AppImage') {
    await checkImage(target, current, signal);
    fs.chmodSync(file, 0o700);
    commit();
    replaceImage(target, file, current, app);
  } else {
    if (!['exe', 'rpm', 'deb'].includes(kind)) throw new Error('Unexpected package');
    if (kind === 'exe') fs.writeFileSync(`${file}:Zone.Identifier`, '[ZoneTransfer]\r\nZoneId=3\r\n');
    commit();
    if (await shell.openPath(file)) throw new Error('Installer did not open');
    return;
  }
  try {
    fs.rmSync(dir, { recursive: true, force: true, maxRetries: 2 });
  } catch {}
}

async function activateMac(target, next, current, expected, app, commit, signal) {
  // Ask Launch Services before touching the installed copy. Keep the candidate in place for system approval.
  try {
    await run('/usr/bin/open', ['-n', '-W', next, '--args', '--litescape-preflight'], { timeout: 120000, signal });
  } catch {
    signal.throwIfAborted();
    return 'approval';
  }
  if ((await signature(next)) !== expected) throw new Error('Changed bundle');
  await checkBundle(target, current);
  commit();
  await replaceBundle(target, next, async (bundle) => {
    app.releaseSingleInstanceLock();
    try {
      await run('/usr/bin/open', ['-n', bundle]);
    } catch (e) {
      app.requestSingleInstanceLock();
      throw e;
    }
  });
}
