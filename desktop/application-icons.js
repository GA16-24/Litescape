import { execFile } from 'node:child_process';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { promisify } from 'node:util';

const run = promisify(execFile);
const limits = { timeout: 4000, maxBuffer: 1024 * 1024, windowsHide: true };
const identity = (name) => typeof name === 'string' && name.trim().toLowerCase().replaceAll(/\s+/g, '');
const leaf = (s) => typeof s === 'string' && s && !/[\\/:\0]/.test(s) && s !== '.' && s !== '..';

function remember(cache, key, value, limit) {
  cache.set(key, value);
  if (cache.size > limit) cache.delete(cache.keys().next().value);
}

// Reject redirects in the installation and its resources, including directory junctions.
async function stamp(file, executable = false) {
  if (process.platform === 'win32') {
    // Don't let a local-looking registry value redirect a shell icon lookup through a junction.
    const parents = [];
    for (let p = path.dirname(file); p !== path.dirname(p); p = path.dirname(p)) parents.push(p);
    for (const dir of parents.reverse()) if (!(await fs.lstat(dir)).isDirectory()) return;
  }
  const entry = await fs.lstat(file);
  if (!entry.isFile() || !entry.size || (executable && process.platform !== 'win32' && !(entry.mode & 0o111))) return;
  if (!executable && entry.size > 8 * 1024 * 1024) return;
  if (path.relative(file, await fs.realpath(file))) return;
  return { file, size: entry.size, dev: entry.dev, ino: entry.ino, mtime: entry.mtimeMs, ctime: entry.ctimeMs };
}

async function entries(dir) {
  try {
    if ((await fs.lstat(dir)).isDirectory() && !path.relative(dir, await fs.realpath(dir))) {
      return await fs.readdir(dir, { withFileTypes: true });
    }
  } catch {
    // Optional application directories may be absent.
  }
  return [];
}

async function macApps(roots, cache, command) {
  const files = [];
  for (const root of roots) {
    for (const entry of await entries(root)) {
      if (entry.isDirectory() && entry.name.endsWith('.app')) files.push(path.join(root, entry.name, 'Contents'));
    }
  }
  if (files.length > 512) return [];
  const apps = [];
  // plutil handles both binary and XML property lists. Limit simultaneous processes on a cold scan.
  async function worker() {
    while (files.length) {
      const dir = files.pop();
      try {
        const file = path.join(dir, 'Info.plist');
        const version = await stamp(file);
        if (!version) continue;
        const key = JSON.stringify(version);
        if (!cache.has(key)) {
          const { stdout } = await command('/usr/bin/plutil', ['-convert', 'json', '-o', '-', '--', file], limits);
          const info = JSON.parse(stdout);
          const { CFBundleExecutable: bin, CFBundleIconFile: icon, CFBundleIdentifier: id } = info;
          if (info.CFBundlePackageType !== 'APPL' || !leaf(id) || !leaf(bin) || !leaf(icon)) {
            remember(cache, key, null, 512);
            continue;
          }
          remember(
            cache,
            key,
            {
              names: [info.CFBundleDisplayName, info.CFBundleName, id],
              executables: [path.join(dir, 'MacOS', bin)],
              icon: path.join(dir, 'Resources', /\.(icns|png)$/i.test(icon) ? icon : `${icon}.icns`),
              key,
            },
            512,
          );
        }
        if (cache.get(key)) apps.push(cache.get(key));
      } catch {
        // Ignore unreadable or incomplete bundles.
      }
    }
  }
  await Promise.all(Array.from({ length: 4 }, worker));
  return apps;
}

// Registry values stay data. Never evaluate a command line, expand variables or open a remote icon.
const registrations = String.raw`
[Console]::OutputEncoding = [Text.Encoding]::UTF8
$keys = 'HKLM:\Software\Microsoft\Windows\CurrentVersion\Uninstall\*',
        'HKLM:\Software\WOW6432Node\Microsoft\Windows\CurrentVersion\Uninstall\*',
        'HKCU:\Software\Microsoft\Windows\CurrentVersion\Uninstall\*'
$apps = Get-ItemProperty -Path $keys -ErrorAction SilentlyContinue |
  Where-Object { $_.DisplayName -and $_.DisplayIcon } | Select-Object DisplayName,DisplayIcon
ConvertTo-Json -InputObject @($apps) -Compress`;

async function windowsApps(env, command) {
  if (!/^[a-z]:\\Windows$/i.test(env.SystemRoot)) return [];
  const shell = path.win32.join(env.SystemRoot, 'System32/WindowsPowerShell/v1.0/powershell.exe');
  const { stdout } = await command(shell, ['-NoProfile', '-NonInteractive', '-Command', registrations], limits);
  const roots = [env.ProgramFiles, env['ProgramFiles(x86)'], env.LOCALAPPDATA].filter((s) => /^[a-z]:\\/i.test(s));
  const apps = new Map();
  for (const { DisplayName: name, DisplayIcon: icon } of JSON.parse(stdout)) {
    const match = /^(?:"([^"]+\.exe)"|([^",]+\.exe))(?:,\s*0)?$/i.exec(icon);
    if (!match) continue;
    const file = match[1] ?? match[2];
    if (!/^[a-z]:\\[^:"%]+$/i.test(file) || path.win32.normalize(file) !== file) continue;
    if (!roots.some((root) => file.toLowerCase().startsWith(`${root.toLowerCase()}\\`))) continue;
    if (identity(path.win32.basename(file).slice(0, -4)) !== identity(name)) continue;
    apps.set(file.toLowerCase(), { names: [name], executables: [file], icon: file, key: name });
  }
  return [...apps.values()];
}

function desktopEntry(text, id, bins) {
  const section = text.split(/^\[Desktop Entry\]\s*$/m)[1]?.split(/^\[/m, 1)[0];
  if (!section) return;
  const fields = Object.fromEntries([...section.matchAll(/^(\w+)=(.*)$/gm)].map(([, k, v]) => [k, v.trim()]));
  if (fields.Type !== 'Application' || fields.Hidden === 'true' || !fields.Name || !fields.Icon || !fields.Exec) return;
  // Only check the first token for an installed executable. No command or arguments are run.
  const bin = /^(?:"([^"]+)"|([^\s"]+))(?=\s|$)/.exec(fields.Exec);
  if (!bin) return;
  const program = bin[1] ?? bin[2];
  const executables = leaf(program) ? bins.map((base) => path.join(base, program)) : [program];
  if (!executables.every((p) => path.isAbsolute(p) && path.normalize(p) === p)) return;
  return { names: [fields.Name, id], executables, icon: fields.Icon };
}

async function linuxApps(roots, bins, cache) {
  const apps = [];
  const seen = new Set();
  for (const root of roots) {
    const dir = path.join(root, 'applications');
    for (const entry of await entries(dir)) {
      if (!entry.name.endsWith('.desktop') || seen.has(entry.name)) continue;
      seen.add(entry.name);
      if (seen.size > 2048) return [];
      if (!entry.isFile()) continue;
      try {
        const file = path.join(dir, entry.name);
        const version = await stamp(file);
        if (!version || version.size > 65536) continue;
        const key = JSON.stringify(version);
        if (!cache.has(key)) {
          const parsed = desktopEntry(await fs.readFile(file, 'utf8'), entry.name.slice(0, -8), bins);
          remember(cache, key, parsed && { ...parsed, key }, 2048);
        }
        if (cache.get(key)) apps.push(cache.get(key));
      } catch {
        // An entry may disappear while the desktop database is being refreshed.
      }
    }
  }
  return apps;
}

async function iconThemes(env, home) {
  const config = env.XDG_CONFIG_HOME || path.join(home, '.config');
  for (const gtk of ['gtk-4.0', 'gtk-3.0']) {
    const file = path.join(config, gtk, 'settings.ini');
    const info = await stamp(file).catch(() => null);
    if (info && info.size <= 65536) {
      const text = await fs.readFile(file, 'utf8').catch(() => '');
      const theme = /^gtk-icon-theme-name\s*=\s*(.+)$/m.exec(text)?.[1].trim();
      if (leaf(theme) && theme !== 'hicolor') return [theme, 'hicolor'];
    }
  }
  return ['hicolor'];
}

async function themeIcon(icon, roots, themes) {
  const files = [];
  if (path.isAbsolute(icon)) {
    if (path.normalize(icon) !== icon || !icon.endsWith('.png')) return;
    if (roots.some((root) => ['icons', 'pixmaps'].some((dir) => icon.startsWith(`${path.join(root, dir)}${path.sep}`))))
      files.push(icon);
  } else if (leaf(icon)) {
    const name = icon.endsWith('.png') ? icon : `${icon}.png`;
    for (const theme of themes) {
      for (const size of [32, 48, 64, 128, 256, 512, 16]) {
        for (const root of roots) files.push(path.join(root, 'icons', theme, `${size}x${size}`, 'apps', name));
      }
    }
    for (const root of roots) files.push(path.join(root, 'pixmaps', name));
  }
  for (const file of files) {
    const version = await stamp(file).catch(() => null);
    if (version) return version;
  }
}

// Electron's file icons can be generic without a graphical login. ImageIO via sips also reads legacy ICNS.
async function convertMac(file, command) {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'litescape-icon-'));
  try {
    const out = path.join(dir, 'icon.png');
    await command(
      '/usr/bin/sips',
      ['--resampleHeightWidth', '32', '32', '-s', 'format', 'png', file, '--out', out],
      limits,
    );
    return await fs.readFile(out);
  } finally {
    await fs.rm(dir, { recursive: true, force: true });
  }
}

/** Main process only. Callers supply known application names, never profile paths or renderer queries. */
export function applicationIcons({ app, nativeImage }, options = {}) {
  const { platform = process.platform, env = process.env, command = run, inspectExecutable = stamp } = options;
  const home = os.homedir();
  const roots =
    options.roots ??
    (platform === 'darwin'
      ? ['/Applications', path.join(home, 'Applications'), '/System/Applications']
      : [
          env.XDG_DATA_HOME || path.join(home, '.local/share'),
          ...(env.XDG_DATA_DIRS || '/usr/local/share:/usr/share').split(':'),
        ].filter((s) => path.isAbsolute(s)));
  const bins = options.bins ?? [path.join(home, '.local/bin'), '/usr/local/bin', '/usr/bin'];
  const metadata = new Map();
  const images = new Map();
  let pending;
  async function discover() {
    if (platform === 'darwin') return macApps(roots, metadata, command);
    if (platform === 'win32') return windowsApps(env, command);
    if (platform === 'linux') return linuxApps(roots, bins, metadata);
    return [];
  }
  return async (labels) => {
    const icons = {};
    const requested = new Set([...labels].filter(leaf));
    if (!requested.size) return icons;
    pending ??= discover()
      .catch(() => [])
      .finally(() => {
        pending = null;
      });
    const apps = await pending;
    const themes = platform === 'linux' ? await iconThemes(env, home) : [];
    for (const label of requested) {
      const key = identity(label);
      if (!key) continue;
      const matches = apps.filter(({ names }) => names.some((name) => identity(name) === key));
      if (matches.length !== 1) continue;
      const entry = matches[0];
      try {
        let executable;
        for (const file of entry.executables) {
          executable = await inspectExecutable(file, true).catch(() => null);
          if (executable) break;
        }
        if (!executable) continue;
        const resource =
          platform === 'linux'
            ? await themeIcon(entry.icon, roots, themes)
            : platform === 'darwin'
              ? await stamp(entry.icon)
              : executable;
        if (!resource) continue;
        const version = JSON.stringify([entry.key, executable, resource]);
        if (!images.has(version)) {
          const image =
            platform === 'win32'
              ? await app.getFileIcon(entry.icon)
              : nativeImage.createFromBuffer(
                  platform === 'darwin' ? await convertMac(entry.icon, command) : await fs.readFile(resource.file),
                );
          if (image.isEmpty()) continue;
          const png = image.resize({ width: 32, height: 32 }).toPNG({ scaleFactor: 1 });
          if (!png.length || png.length > 16384) continue;
          remember(images, version, png.toString('base64'), 64);
        }
        icons[label] = images.get(version);
      } catch {
        // A missing or unreadable icon leaves this row on its neutral fallback.
      }
    }
    return icons;
  };
}
