import { lstat } from 'node:fs/promises';
import path from 'node:path';

// These schemes overlap. Prism and GDLauncher can both handle modrinth:// and curseforge://.
// Only ask the OS about fixed schemes, and check the handler against the launcher on the row.
const handlers = new Map([
  ['Modrinth App', { scheme: 'modrinth', app: 'Modrinth App', linux: 'ModrinthApp' }],
  [
    'Prism Launcher',
    { scheme: 'prismlauncher', app: 'PrismLauncher', binary: 'prismlauncher', linux: 'prismlauncher' },
  ],
  ['CurseForge', { scheme: 'curseforge', app: 'CurseForge', linux: 'curseforge' }],
  ['GDLauncher', { scheme: 'gdlauncher', app: 'GDLauncher', linux: 'gdlauncher' }],
]);

// Other launchers with a conventional application bundle or Program Files installation.
// Portable copies, Java launchers and game folders don't identify an installed application.
const standalone = new Map([
  ['Minecraft Launcher', { bundle: 'Minecraft', binary: 'launcher', exe: 'MinecraftLauncher' }],
  ['ATLauncher', { bundle: 'ATLauncher', binary: 'ATLauncher', exe: 'ATLauncher' }],
  ['PolyMC', { bundle: 'PolyMC', binary: 'polymc', exe: 'polymc' }],
  ['MultiMC', { bundle: 'MultiMC', binary: 'MultiMC' }],
]);

function windowsRoots(env) {
  return [...new Set([env.ProgramFiles, env['ProgramFiles(x86)']])].filter((p) =>
    /^[a-z]:\\Program Files(?: \(x86\))?$/i.test(p),
  );
}

// The OS can retain a registration after removal. Do not follow redirects into other locations.
async function installed(file, platform, stat) {
  const paths = platform === 'win32' ? path.win32 : path.posix;
  const parents = [];
  for (let dir = paths.dirname(file); dir !== paths.dirname(dir); dir = paths.dirname(dir)) parents.push(dir);
  for (const dir of parents.reverse()) if (!(await stat(dir)).isDirectory()) return false;
  const entry = await stat(file);
  return entry.isFile() && entry.size > 0 && (platform === 'win32' || (entry.mode & 0o111) !== 0);
}

async function registered(app, label, spec, { platform, env, stat }) {
  const info = await app.getApplicationInfoForProtocol(`${spec.scheme}://`);
  const name = platform === 'darwin' ? info.name.replace(/\.app$/, '') : info.name;
  if (name !== label && name !== spec.app) return;
  let file;
  if (platform === 'darwin') {
    if (info.path !== `/Applications/${spec.app}.app`) return;
    file = `${info.path}/Contents/MacOS/${spec.binary ?? spec.app}`;
  } else if (platform === 'win32') {
    const roots = windowsRoots(env);
    if (/^[a-z]:\\Users\\[^\\/:.][^\\/:]*\\AppData\\Local$/i.test(env.LOCALAPPDATA)) {
      roots.push(env.LOCALAPPDATA, path.win32.join(env.LOCALAPPDATA, 'Programs'));
    }
    const match = roots.some((root) =>
      [label, spec.app].some(
        (folder) =>
          path.win32.join(root, folder, `${spec.binary ?? spec.app}.exe`).toLowerCase() === info.path.toLowerCase(),
      ),
    );
    if (!match) return;
    file = info.path;
  } else if (platform === 'linux') {
    if (!['/usr/bin', '/usr/local/bin', `/opt/${spec.app}`].some((dir) => info.path === `${dir}/${spec.linux}`)) return;
    file = info.path;
  } else return;
  if (await installed(file, platform, stat)) return info.icon;
}

async function application(app, label, spec, { platform, env, stat }) {
  if (platform === 'darwin') {
    const bundle = `/Applications/${spec.bundle}.app`;
    if (await installed(`${bundle}/Contents/MacOS/${spec.binary}`, platform, stat)) return app.getFileIcon(bundle);
  } else if (platform === 'win32' && spec.exe) {
    const found = [];
    for (const root of windowsRoots(env)) {
      const file = path.win32.join(root, label, `${spec.exe}.exe`);
      try {
        if (await installed(file, platform, stat)) found.push(file);
      } catch (e) {
        if (e.code !== 'ENOENT') throw e;
      }
    }
    if (found.length === 1) return app.getFileIcon(found[0]);
  }
}

/** Resolve only discovered launcher labels. Only small PNGs leave the main process. */
export async function launcherIcons(
  labels,
  app,
  system = { platform: process.platform, env: process.env, stat: lstat },
) {
  const icons = {};
  for (const label of new Set(labels)) {
    try {
      let image;
      if (handlers.has(label)) image = await registered(app, label, handlers.get(label), system);
      else if (standalone.has(label)) image = await application(app, label, standalone.get(label), system);
      if (!image || image.isEmpty()) continue;
      const png = image.resize({ width: 32, height: 32 }).toPNG({ scaleFactor: 1 });
      if (png.length && png.length <= 16384) icons[label] = png.toString('base64');
    } catch {
      // No handler, inaccessible install or missing OS artwork. Keep the neutral icon.
    }
  }
  return icons;
}
