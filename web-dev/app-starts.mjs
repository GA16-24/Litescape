// Starts the packaged desktop app with a schematic and waits for its first window to list instances, which takes the
// main process's modules, the preload script, the page's own modules and the bundled mod jar, and for the schematic
// to show, which takes readfile.js's process inside the package.
//   ./gradlew assemble && npm ci --prefix web-dev && (cd desktop && npm ci && npm run dist) && node web-dev/app-starts.mjs
import { globSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { _electron } from 'playwright-core';

const APP = {
  darwin: 'mac*/Litescape.app/Contents/MacOS/Litescape',
  win32: 'win*-unpacked/Litescape.exe',
  linux: `linux${process.arch === 'arm64' ? '-arm64' : ''}-unpacked/litescape`,
};
const dist = join(import.meta.dirname, '../desktop/dist');
const [exe] = globSync(APP[process.platform], { cwd: dist });
if (!exe) throw new Error(`No ${APP[process.platform]} in desktop/dist`);

// The app updates the mod in every Minecraft instance it finds, so it gets a home with none.
const COTTAGE = join(import.meta.dirname, '../src/gametest/resources/litescape/cottage.litematic');
const home = mkdtempSync(join(tmpdir(), 'litescape-app-'));
writeFileSync(join(home, 'lang.json'), '"en"');
// CI's Ubuntu doesn't let an unpacked app set up Chromium's sandbox, and has no GPU: WebGL is software there.
const linux = process.platform === 'linux' ? ['--no-sandbox', '--enable-unsafe-swiftshader'] : [];
let app;
try {
  app = await _electron.launch({
    executablePath: join(dist, exe),
    args: [`--user-data-dir=${home}`, ...linux, COTTAGE],
    env: { ...process.env, HOME: home, USERPROFILE: home, APPDATA: home, XDG_DATA_HOME: home },
    timeout: 60_000,
  });
  const errors = [];
  app.on('window', (w) => w.on('pageerror', (e) => errors.push(e.message)));
  // Either window can open first.
  const windowAt = async (part) => {
    for (let k = 0; k < 600; k++, await new Promise((r) => setTimeout(r, 100))) {
      const w = app.windows().find((w) => w.url().includes(part));
      if (w) return w;
    }
    throw new Error(`No window at ${part}`);
  };
  await (await windowAt('waiting.html')).getByText('No Minecraft instances found').waitFor();
  const view = await windowAt('#/file/');
  // The build's size and blocks: it read. If not, what the window shows instead says why.
  await view
    .locator('#inspector .facts')
    .waitFor({ timeout: 60_000 })
    .catch(async (e) => {
      const shows = (await view.locator('body').textContent()).replace(/\s+/g, ' ').slice(0, 600);
      throw new Error(`${e.message}\nPage errors: ${errors.join(' | ')}\nThe window shows: ${shows}`);
    });
  console.log(`${exe} starts and shows a schematic`);
} finally {
  await app?.close();
  rmSync(home, { recursive: true, force: true, maxRetries: 10 });
}
