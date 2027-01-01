// Open a schematic in the packaged desktop app with an empty home. Check the launcher, the rendered build
// and the separate Farm Test window without installing Minecraft or starting a server.
//   ./gradlew assemble && npm ci --prefix web-dev && (cd desktop && npm ci && npm run dist) && node web-dev/app-starts.mjs
// On headless Linux, prefix the last command with xvfb-run -a -s "-screen 0 1280x1024x24" for the desktop layout.
import assert from 'node:assert/strict';
import { hash } from 'node:crypto';
import {
  copyFileSync,
  existsSync,
  globSync,
  mkdtempSync,
  readFileSync,
  renameSync,
  rmSync,
  utimesSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { gunzipSync } from 'node:zlib';
import { _electron } from 'playwright-core';
import de from '../desktop/locales/de.js';
import { nbt, pack } from '../desktop/nbt-fixture.mjs';
import { launchPackaged } from '../desktop/packaged-check.mjs';
import { assertPlankCopy, plankHouse } from '../desktop/studio-spatial-fixture.mjs';
import { cottage } from './cottage.mjs';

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
const HOUSE_MTIME_SECONDS = 1700000100;
const home = mkdtempSync(join(tmpdir(), 'litescape-app-'));
writeFileSync(join(home, 'lang.json'), '"en"');
// Keep the startup check offline until the manual check below supplies the packaged version.
writeFileSync(join(home, 'update.json'), JSON.stringify({ checked: Date.now(), latest: '0.0.0' }));
const errors = [];
let app;
async function launch(...files) {
  app = await launchPackaged(_electron, join(dist, exe), home, files);
  app.on('window', (w) => w.on('pageerror', (e) => errors.push(e.message)));
}
try {
  await launch(COTTAGE);
  // Either window can open first.
  const windowAt = async (part) => {
    for (let k = 0; k < 600; k++, await new Promise((r) => setTimeout(r, 100))) {
      const w = app.windows().find((w) => w.url().includes(part));
      if (w) return w;
    }
    throw new Error(`No window at ${part}`);
  };
  const launcher = await windowAt('waiting.html');
  await launcher.getByText('No Minecraft instances found').waitFor();
  // Leave the next instance scan unfinished. The launcher must still open both kinds of viewer.
  await app.evaluate(({ ipcMain }) => {
    ipcMain.removeHandler('instances');
    ipcMain.handle('instances', () => new Promise(() => {}));
  });
  await launcher.evaluate(() => window.dispatchEvent(new Event('focus')));
  await launcher.locator('#add:disabled').waitFor();
  await launcher.locator('header #open:enabled').waitFor();
  const view = await windowAt('#/file/');
  // The build's size and blocks: it read. If not, what the window shows instead says why.
  await view
    .locator('#inspector .facts')
    .waitFor({ timeout: 60_000 })
    .catch(async (e) => {
      const shows = (await view.locator('body').textContent()).replace(/\s+/g, ' ').slice(0, 600);
      throw new Error(`${e.message}\nPage errors: ${errors.join(' | ')}\nThe window shows: ${shows}`);
    });
  const title = async (page) => (await app.browserWindow(page)).evaluate((win) => win.getTitle());
  assert.equal(await title(view), 'cottage · Litescape');
  assert.equal(await view.locator('#farm, #farm-agree, #farm-run').count(), 0);
  assert.equal(
    await view.evaluate(() => performance.getEntriesByType('resource').some((r) => r.name.endsWith('/api/farm'))),
    false,
  );
  assert.deepEqual(
    app
      .windows()
      .map((w) => w.url())
      .sort(),
    [launcher.url(), view.url()].sort(),
  );
  assert.deepEqual(await launcher.evaluate(() => window.litescape.server()), {
    state: 'stopped',
    log: [],
    eula: false,
    load: null,
  });
  assert.equal(existsSync(join(home, 'server')), false);
  assert.equal(existsSync(join(home, '.minecraft')), false);
  assert.equal(existsSync(join(home, 'Library/Application Support/minecraft')), false);
  await view.locator('#overlay').waitFor({ state: 'hidden' });
  const { x, y } = await cottage(view);
  await view.mouse.move(x, y);
  await view.locator('#hover .hc-pos').waitFor({ timeout: 5000 });
  await view.locator('#jump-mats').click();
  await view.locator('#materials:focus').waitFor();

  const showHome = async () => {
    const homeWindow = await app.browserWindow(launcher);
    assert.equal(await homeWindow.evaluate((win) => win.isVisible()), false);
    await app.evaluate(
      ({ Menu }, labels) => {
        const items = Menu.getApplicationMenu().items.flatMap((item) => item.submenu?.items ?? []);
        items.find((item) => labels.includes(item.label)).click();
      },
      ['New Window', de['New Window']],
    );
    assert.equal(await homeWindow.evaluate((win) => win.isVisible()), true);
  };
  await showHome();
  await launcher.locator('#farm').click();
  const farm = await windowAt('farm.html');
  await farm.locator('#farm-agree').waitFor();
  assert.equal(await title(farm), 'Farm Test');
  assert.equal(await farm.locator('#farm-agree').isChecked(), false);
  await farm.locator('.mat-tick').first().click();
  await view.locator('.mat-tick:checked').first().waitFor();
  await farm.locator('#farm-pick-afk').click();
  // Opening another file can push the one being tested off the end of the recent list.
  const recent = Array.from({ length: 49 }, (_, i) => join(home, `old-${i}.litematic`));
  writeFileSync(join(home, 'schematics.json'), JSON.stringify([...recent, COTTAGE]));
  const other = join(home, 'cottage.litematic');
  copyFileSync(COTTAGE, other);
  utimesSync(other, 1699999900, 1699999900);
  await app.evaluate(({ dialog }, file) => {
    dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [file] });
  }, other);
  await view.close();
  await launcher.locator('#open').click();
  const reopened = await windowAt('viewer/index.html');
  await reopened.locator('#jump-mats').waitFor();
  assert.equal(await title(reopened), 'cottage · Litescape');
  assert.equal(await reopened.locator('#farm').count(), 0);
  const { files } = await farm.evaluate(() => fetch('/api/state').then((r) => r.json()));
  assert.equal(files.length, 2);
  assert.deepEqual(
    [farm, reopened].map((page) => new URL(page.url()).hash).sort(),
    files.map(({ id }) => `#/file/${id}`).sort(),
  );
  await reopened.locator('#set-lang').selectOption('de', { force: true });
  await reopened.locator('html[lang="de"] #jump-mats').waitFor();
  await launcher.locator('html[lang="de"]').waitFor();
  await farm.locator('#farm-pick-afk[aria-pressed=true]').waitFor();
  await farm.locator('#farm-pick-afk').click();

  // Simulate a ready server and capture requests without accepting the EULA or starting Minecraft.
  await farm.evaluate(() => {
    const request = window.fetch;
    window.runs = [];
    window.fetch = (url, options) => {
      if (!String(url).startsWith('api/farm')) return request(url, options);
      if (options?.method === 'POST') window.runs.push(url);
      return Promise.resolve(Response.json({ eula: true }));
    };
  });
  const replaceLevers = async () => {
    await farm.locator('#farm-pick-flip').waitFor();
    await farm.locator('[data-swap="minecraft:lever"]').evaluate((button) => button.click());
    await farm.locator('#palette-input').fill('Dirt');
    await farm.locator('#palette-list').getByText('minecraft:dirt', { exact: true }).click();
    await farm.locator('#farm [data-swap-save]').waitFor();
    assert.equal(await farm.locator('#farm-pick-flip').count(), 0);
    assert.ok(await farm.locator('#farm-run').isDisabled());
  };
  await farm.locator('#farm-run:enabled').waitFor();
  await replaceLevers();
  await farm.locator('#farm-run').evaluate((button) => {
    button.disabled = false;
    button.click();
  });
  assert.deepEqual(await farm.evaluate(() => window.runs), []);
  // Both save buttons can still be on screen while a reload prepares a different palette.
  const saves = await farm.evaluate(() => {
    const request = window.fetch;
    const attempts = [];
    window.fetch = (url, options) => {
      if (!String(url).startsWith('api/file/save')) return request(url, options);
      attempts.push(url);
      return Promise.resolve(Response.json({}));
    };
    document.querySelector('#act-refresh').click();
    for (const button of document.querySelectorAll('[data-swap-save]')) {
      button.disabled = false;
      button.click();
    }
    window.fetch = request;
    return attempts;
  });
  assert.deepEqual(saves, []);
  await farm.locator('#overlay').waitFor({ state: 'hidden' });
  await farm.locator('#farm [data-swap-reset]').click();
  await farm.locator('#farm-run:enabled').waitFor();
  await replaceLevers();
  await app.evaluate(
    ({ dialog }, filePath) => {
      dialog.showSaveDialog = async () => ({ canceled: false, filePath });
    },
    join(home, 'edited.litematic'),
  );
  await farm.locator('#farm [data-swap-save]').click();
  await farm.locator('#farm-run:enabled').click();
  assert.equal(await farm.locator('#farm-pick-flip').count(), 0);
  const [run] = await farm.evaluate(() => window.runs);
  const query = new URL(run, farm.url()).searchParams;
  const state = await farm.evaluate(() => fetch('/api/state').then((r) => r.json()));
  const copy = state.files.find((file) => file.name === 'edited');
  assert.equal(query.get('id'), copy.id);
  assert.equal(query.get('modified'), String(copy.modified));
  assert.equal(query.get('revision'), hash('sha256', readFileSync(join(home, 'edited.litematic'))));
  assert.equal(existsSync(join(home, 'server')), false);
  // Exercise the packaged preload and page checks without fetching a release or running an installer.
  await app.evaluate(({ app, net }) => {
    net.fetch = async () => Response.json({ tag_name: `v${app.getVersion()}` });
  });
  await assert.rejects(
    launcher.evaluate(() => window.litescape.update('install')),
    /Not allowed/,
  );
  await showHome();
  const toolbar = launcher.locator('#upgrade');
  await toolbar.focus();
  await launcher.evaluate(() => window.litescape.update('check'));
  await launcher.getByRole('tooltip').getByText('Du bist auf dem neuesten Stand').waitFor({ timeout: 10000 });
  await toolbar.press('Escape');
  await launcher.locator('#update-tip').waitFor({ state: 'hidden' });
  assert.equal(
    app.windows().some((w) => w.url().endsWith('/update.html')),
    false,
  );
  const bundled = await app.evaluate(() => process.resourcesPath);
  checkJars(join(import.meta.dirname, '../build/libs'), join(bundled, 'mod'));
  assert.equal(await farm.locator('#studio-enter').isVisible(), false);
  await studioCopy(reopened, other, join(home, 'studio-copy.litematic'), farm);

  await reopened.close();
  const legacy = join(home, 'Legacy path.litematic');
  const saved = join(home, 'Replaced path.litematic');
  writeFileSync(legacy, legacyPath('minecraft:oak_planks'));
  await app.evaluate(
    ({ dialog }, [file, filePath]) => {
      dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [file] });
      dialog.showSaveDialog = async () => ({ canceled: false, filePath });
    },
    [legacy, saved],
  );
  await launcher.locator('#open').click();
  const pathView = await windowAt('viewer/index.html');
  await saveDuringRefresh(pathView, legacy, saved);
  await pathView.close();

  const house = join(home, 'Plank House.litematic');
  writeFileSync(house, plankHouse());
  utimesSync(house, HOUSE_MTIME_SECONDS, HOUSE_MTIME_SECONDS);
  await app.evaluate(({ dialog }, file) => {
    dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [file] });
  }, house);
  await launcher.locator('#open').click();
  const roof = await windowAt('viewer/index.html');
  await roof.locator('#jump-mats').waitFor();
  await resetWhileNamesLoad(roof);
  await studioRoof(roof, house, join(home, 'Spruce Roof.litematic'));

  // A fresh process builds the native menu with the language saved by the viewer.
  await app.close();
  await launch();
  const restarted = await windowAt('waiting.html');
  await restarted.locator('html[lang="de"]').waitFor();
  const viewLabels = await app.evaluate(({ Menu }) => {
    const view = Menu.getApplicationMenu().items.find((item) => item.role === 'viewmenu');
    const label = (role) => view.submenu.items.find((item) => item.visible && item.role === role).label;
    return [view.label, label('resetzoom'), label('zoomin'), label('zoomout')];
  });
  assert.deepEqual(viewLabels, [de.View, de['Actual Size'], de['Zoom In'], de['Zoom Out']]);

  // Closing the middle window leaves a gap. Its replacement must not share the third window's title.
  const newWindow = async () => {
    const [page] = await Promise.all([
      app.waitForEvent('window'),
      app.evaluate(({ Menu }, label) => {
        const items = Menu.getApplicationMenu().items.flatMap((item) => item.submenu?.items ?? []);
        items.find((item) => item.label === label).click();
      }, de['New Window']),
    ]);
    await page.locator('html[lang="de"]').waitFor();
    return page;
  };
  const second = await newWindow();
  const third = await newWindow();
  assert.equal(await title(second), 'Litescape (2)');
  // The main process releases the number on BrowserWindow's closed event, after the page can be gone.
  const middle = await app.browserWindow(second);
  await middle.evaluate(
    (win) =>
      new Promise((resolve) => {
        win.once('closed', () => resolve());
        win.close();
      }),
  );
  const replacement = await newWindow();
  assert.equal(await title(replacement), 'Litescape (2)');
  assert.equal(await title(third), 'Litescape (3)');
  assert.equal(await title(restarted), 'Litescape');
  assert.deepEqual(errors, []);
  console.log(`${exe} opens schematics separately from Farm Test`);
} finally {
  await app?.close();
  rmSync(home, { recursive: true, force: true, maxRetries: 10 });
}

function checkJars(input, bundled) {
  const jars = globSync('*.jar', { cwd: input })
    .filter((name) => !name.endsWith('-sources.jar'))
    .sort();
  assert.ok(jars.length, 'No mod jars supplied to packaging');
  assert.deepEqual(globSync('*.jar', { cwd: bundled }).sort(), jars, 'Unexpected packaged mod inventory');
  for (const name of jars) {
    const digest = (dir) => hash('sha256', readFileSync(join(dir, name)));
    assert.equal(digest(bundled), digest(input), `Wrong packaged bytes for ${name}`);
  }
}

// Start the lazy import just as the poll returns a new listing. Try again with the refresh queued.
async function studioRefresh(page, source) {
  await page.evaluate(() => {
    const get = window.fetch;
    window.fetch = async (...args) => {
      const response = await get(...args);
      if (args[0] !== 'api/state') return response;
      const state = await response.json();
      if (state.files.some((f) => location.hash === `#/file/${f.id}` && f.modified === 1700000000000)) {
        window.fetch = get;
        const enter = document.getElementById('studio-enter');
        const entering = enter.onclick();
        const delay = window.setTimeout;
        window.setTimeout = (fn, ms, ...rest) => {
          if (ms !== 450) return delay(fn, ms, ...rest);
          window.setTimeout = delay;
          const staleEntry = enter.onclick();
          return delay(async () => {
            await Promise.all([entering, staleEntry]);
            window.refreshRan = !document.getElementById('studio');
            fn();
          }, ms);
        };
      }
      return Response.json(state);
    };
  });
  utimesSync(source, 1700000000, 1700000000);
  await page.waitForFunction(() => window.refreshRan !== undefined);
  assert.ok(await page.evaluate(() => window.refreshRan));
  await page.locator('#studio-enter').waitFor();
  await page.locator('#overlay').waitFor({ state: 'hidden' });
}

// The regular Desktop entry must use the same file picker and leave the normal viewer untouched.
async function studioCopy(page, source, path, farm) {
  const original = hash('sha256', readFileSync(source));
  const url = page.url();
  await page.locator('#overlay').waitFor({ state: 'hidden' });
  await studioRefresh(page, source);
  const mesher = page.workers().find((worker) => worker.url().endsWith('/mesher.js'));
  // Throw inside the real unlimited Desktop worker. Only its normal handler can release Studio.
  const failMeshes = (count) =>
    mesher.evaluate((left) => {
      const chunk = self.chunk;
      self.chunk = (opts, ...args) => {
        if (!opts.studio || opts.maxFaces !== Infinity) return chunk(opts, ...args);
        if (!--left) self.chunk = chunk;
        throw new RangeError('Studio chunk fault');
      };
    }, count);
  const order = page.locator('#layer-mode [data-mode=order]');
  const stage = page.locator('#layer-slider');
  // Capture one fresh stage per action, regardless of how many chunks the worker sends.
  const stageMask = async (action) => {
    await mesher.evaluate(() => {
      const chunk = self.chunk;
      self.stage = Promise.withResolvers();
      self.chunk = (opts, vis, ...args) => {
        if (opts.step === 1 && vis.includes(2)) {
          self.chunk = chunk;
          self.stage.resolve(vis.toString());
        }
        return chunk(opts, vis, ...args);
      };
    });
    await action();
    return mesher.evaluate(() => {
      const { promise, reject } = self.stage;
      const timer = setTimeout(() => reject(Error('Missing Order ghosts')), 5000);
      return promise.finally(() => clearTimeout(timer));
    });
  };
  await order.click();
  await page.waitForFunction(() => +document.getElementById('layer-slider').max > 1);
  const mask = await stageMask(() => stage.fill('1'));
  await page.locator('#studio-enter').click();
  const review = page.locator('#st-panel [data-action=review]');
  await review.waitFor();
  assert(await review.isDisabled());
  const input = page.locator('#palette-input');
  const compose = async () => {
    const selected = await input.getAttribute('aria-activedescendant');
    assert.ok(selected);
    for (const key of ['ArrowDown', 'Enter', 'Escape']) {
      for (const ime of [{ isComposing: true }, { keyCode: 229 }]) {
        const allowed = await input.evaluate(
          (el, init) => el.dispatchEvent(new KeyboardEvent('keydown', { bubbles: true, cancelable: true, ...init })),
          { key, ...ime },
        );
        assert.ok(allowed);
        assert.ok(await input.isVisible());
        assert.equal(await input.getAttribute('aria-activedescendant'), selected);
      }
    }
  };
  const swap = async (fail = false) => {
    await page.locator('#st-nav [data-action=search]').click();
    await input.fill('minecraft:lever');
    await compose();
    await input.press('Enter');
    await page.locator('#st-panel [data-action=whole]').click();
    await page.locator('#st-panel [data-action=replace]').click();
    await input.fill('minecraft:dirt');
    await compose();
    await input.press('Enter');
    if (fail) await page.locator('#toasts .error .t-close').click();
    else {
      assert.ok(await review.isDisabled());
      await page.locator('#studio-tools [data-tool=apply]').click();
      await page.locator('#st-panel [data-action=review]:enabled').waitFor();
    }
  };
  await failMeshes(1);
  await swap(true);
  assert.ok(await review.isDisabled());
  assert.equal(await stageMask(() => page.locator('#st-header [data-action=exit]').click()), mask);
  await page.locator('#layer-mode [data-mode=order][aria-checked=true]').waitFor();
  await page.waitForFunction(() => document.getElementById('layer-slider').value === '1');
  await page.locator('#layer-mode [data-mode=all]').click();
  await page.locator('#studio-enter').click();
  await swap();
  // With no ordinary viewer draft, another window's language change must still leave Studio intact.
  for (const language of ['en', 'de']) {
    await farm.evaluate((code) => localStorage.setItem('litweb.lang', code), language);
    await page.waitForFunction((code) => document.getElementById('set-lang').value === code, language);
    assert.equal(await page.locator('html').getAttribute('lang'), 'de');
    assert.ok(await review.isEnabled());
  }
  // Failing the undo and the restoration must leave a usable exit without offering a save.
  await failMeshes(2);
  await page.locator('#st-header [data-action=undo]').click();
  await page.locator('#toasts .error .t-close').click();
  assert.ok(await review.isDisabled());
  await page.locator('#st-header [data-action=exit]').click();
  await page.locator('#st-dialog [data-action=discard]').click();
  await page.locator('#overlay').waitFor({ state: 'hidden' });
  await page.locator('#jump-mats').waitFor();
  const { x, y } = await cottage(page);
  await page.locator('[data-pin-add]').click();
  await page.mouse.click(x, y);
  await page.locator('#pin-text').fill('Source only');
  await order.click();
  await page.waitForFunction(() => +document.getElementById('layer-slider').max > 1);
  await stage.fill('1');
  await page.locator('#studio-enter').click();
  await page.locator('#st-modes [data-action=all][aria-pressed=true]').waitFor();
  await swap();
  await page.locator('#st-header [data-action=undo]').click();
  await page.locator('#st-panel [data-action=review]:disabled').waitFor();
  const redo = page.locator('#st-header [data-action=redo]:enabled');
  await redo.waitFor();
  assert.ok(await redo.evaluate((button) => button === document.activeElement), 'Undo should focus Redo');
  await redo.click();
  const undo = page.locator('#st-header [data-action=undo]:enabled');
  await undo.waitFor();
  assert.ok(await undo.evaluate((button) => button === document.activeElement), 'Redo should focus Undo');

  const toggle = page.locator('#studio [data-action=sidebar]');
  assert.equal(await toggle.getAttribute('aria-controls'), 'st-nav');
  await page.locator('#st-nav [data-action=search]').press('ControlOrMeta+b');
  assert.ok(await page.locator('#st-nav').isHidden());
  assert.equal(await toggle.getAttribute('aria-expanded'), 'false');
  assert.ok(await toggle.evaluate((button) => button === document.activeElement));
  await page.keyboard.press('Enter');
  assert.equal(await toggle.getAttribute('aria-expanded'), 'true');
  assert.ok(await page.locator('#st-nav').isVisible());
  await app.evaluate(({ dialog }, filePath) => {
    const choices = [null, filePath, null, 'defer', `${filePath}.late.litematic`, `${filePath}.retry.litematic`];
    dialog.showSaveDialog = async () => {
      const filePath = choices.shift();
      if (filePath === 'defer')
        return new Promise((resolve) => {
          globalThis.chooseCopy = (dest) => resolve({ filePath: dest, canceled: false });
        });
      return { filePath, canceled: !filePath };
    };
  }, path);
  const save = async () => {
    await review.click();
    await page.locator('#st-dialog [data-action=save]').click();
  };
  const schematics = () => globSync('*.litematic', { cwd: home }).sort();
  const beforeCancel = schematics();
  await save();
  await page.locator('#st-panel [data-action=review]:enabled').waitFor();
  assert.equal(page.url(), url);
  assert.deepEqual(schematics(), beforeCancel);
  await save();
  const open = page.locator('#st-dialog [data-action=reopen]');
  await open.waitFor();
  assert.equal(page.url(), url);
  assert.equal(hash('sha256', readFileSync(source)), original);
  assert.notEqual(hash('sha256', readFileSync(path)), original);
  const status = page.locator('#st-status');
  const saved = await status.textContent();
  assert.equal(await status.getAttribute('data-tone'), 'saved');
  // Both cancellation and a failed retry keep the first receipt without reporting another success.
  await page.locator('#st-dialog [data-action=close]').click();
  const afterSave = schematics();
  await save();
  await page.locator('#st-panel [data-action=reopen]:enabled').waitFor();
  assert.deepEqual(schematics(), afterSave);
  assert.equal(await status.getAttribute('data-tone'), '');
  assert.notEqual(await status.textContent(), saved);
  await save();
  await app.evaluate(async () => {
    for (let i = 0; !globalThis.chooseCopy && i < 500; i++) await new Promise((resolve) => setTimeout(resolve, 10));
    if (!globalThis.chooseCopy) throw Error('Save dialog did not open');
  });
  const bytes = readFileSync(source);
  const modified = Buffer.from(bytes);
  modified[4] ^= 1;
  const second = `${path}.second.litematic`;
  try {
    writeFileSync(source, modified);
    utimesSync(source, 1700000000, 1700000000);
    await app.evaluate((_, dest) => {
      globalThis.chooseCopy(dest);
      delete globalThis.chooseCopy;
    }, second);
    await page.locator('#toasts .error .t-close').click();
    assert(!existsSync(second));
    assert.equal(await status.getAttribute('data-tone'), 'error');
    assert(await page.locator('#st-panel [data-action=reopen]').isEnabled());
  } finally {
    writeFileSync(source, bytes);
    utimesSync(source, 1700000000, 1700000000);
  }

  // Change a verified copy after save. A failed reopen must revoke the receipt, even after dismissal.
  const replacement = join(home, 'replacement.tmp');
  writeFileSync(replacement, bytes, { flag: 'wx' });
  renameSync(replacement, path);
  await page.locator('#st-panel [data-action=reopen]').click();
  await page.locator('#toasts .error .t-close').click();
  await page.locator('#st-panel [data-action=review]:enabled').waitFor();
  assert.equal(page.url(), url);
  assert.equal(await page.locator('#studio [data-action=reopen]').count(), 0);
  assert.notEqual(await status.textContent(), saved);
  assert.equal(await page.locator('#pin-text').inputValue(), 'Source only');

  // Fail only the copy's mesh. The restored draft can offer a retry only after another disk check.
  const win = await app.browserWindow(page);
  const size = await win.evaluate((w) => w.getContentSize());
  const retry = page.locator('#st-panel [data-action=reopen]:enabled');
  for (const changeFile of [true, false]) {
    if (!changeFile) {
      await page.locator('#gl').focus();
      for (const key of ['m', 'Enter', 'Enter']) await page.keyboard.press(key);
      await page.locator('#st-panel [data-action=clear]').waitFor();
    }
    await save();
    await open.waitFor();
    if (!changeFile) {
      await win.evaluate((w) => w.setContentSize(960, 660));
      await page.waitForFunction(() => innerWidth <= 960);
    }
    await failMeshes(1);
    await page.evaluate(() => {
      const post = Worker.prototype.postMessage;
      Worker.prototype.postMessage = function (msg, ...args) {
        if (msg.type !== 'mesh' || !msg.opts.studio) return post.call(this, msg, ...args);
        Worker.prototype.postMessage = post;
        window.failCopy = () => {
          delete window.failCopy;
          post.call(this, msg, ...args);
        };
      };
    });
    await open.click();
    await page.waitForFunction(() => !!window.failCopy);
    if (changeFile) {
      const late = `${path}.late.litematic`;
      const time = await page.evaluate(async () => {
        const { files } = await (await fetch('api/state')).json();
        return files.find((f) => f.name === 'studio-copy.litematic.late').modified / 1000;
      });
      writeFileSync(replacement, bytes, { flag: 'wx' });
      utimesSync(replacement, time, time);
      renameSync(replacement, late);
    }
    await page.evaluate(() => window.failCopy());
    if (changeFile) await page.locator('#toasts .error .t-close').click();
    else await retry.waitFor();
    assert.equal(page.url(), url);
    assert.ok(await review.isEnabled());
    assert.equal(await page.locator('#st-panel [data-action=reopen]').count(), changeFile ? 0 : 1);
  }
  // A second recoverable error must not stack over the action or survive a successful retry.
  await failMeshes(1);
  await retry.click();
  await retry.waitFor();
  assert.equal(await status.getAttribute('data-tone'), 'error');
  // Parking the source pin can independently warn about unsaved local notes.
  const previewErrors = page.locator('#toasts .error').filter({ hasText: await status.textContent() });
  assert.equal(await previewErrors.count(), 0);
  await retry.click();
  await page.waitForURL((u) => u.href !== url);
  await page.locator('#st-panel [data-action=review]:disabled').waitFor();
  assert.equal(await status.textContent(), '');
  assert.equal(await previewErrors.count(), 0);
  await win.evaluate((w, [width, height]) => w.setContentSize(width, height), size);
  await page.waitForFunction(() => innerWidth > 960);
  const back = page.locator('#st-header [data-action=back]');
  const forward = page.locator('#st-header [data-action=forward]');
  const copyUrl = page.url();
  const visits = () => page.evaluate(() => navigation.entries().map((entry) => entry.key));
  const keys = await visits();
  assert.equal(await forward.count(), 1, 'Studio needs real file navigation');
  assert.ok(await forward.isDisabled());
  await back.click();
  await page.waitForURL(url);
  await page.locator('#st-header [data-action=forward]:enabled').waitFor();
  await swap();
  await forward.click();
  await page.locator('#st-dialog [data-action=close]').first().click();
  await page.waitForURL(url);
  assert.ok(await review.isEnabled());
  assert.deepEqual(await visits(), keys);
  await page.keyboard.press(process.platform === 'darwin' ? 'Meta+]' : 'Alt+ArrowRight');
  await page.locator('#st-dialog [data-action=discard]').click();
  await page.waitForURL(copyUrl);
  await page.locator('#st-header [data-action=back]:enabled').waitFor();
  assert.ok(await forward.isDisabled());
  assert.ok(await review.isDisabled());
  assert.deepEqual(await visits(), keys);
  assert.equal(hash('sha256', readFileSync(source)), original);
  await page.locator('#st-header [data-action=exit]').click();
  await page.locator('#jump-mats').waitFor();
  assert.equal(await page.locator('#pin-text').count(), 0);
  await page.evaluate((hash) => {
    location.hash = hash;
  }, new URL(url).hash);
  await page.locator('#pin-text').waitFor();
  assert.equal(await page.locator('#pin-text').inputValue(), 'Source only');
  await page.locator('[data-pin-cancel]').click();
  await delayedOrderRecall(page);
}

async function replaceOak(page) {
  await page.locator('#overlay').waitFor({ state: 'hidden' });
  await page.locator('[data-swap="minecraft:oak_planks"]').evaluate((button) => button.click());
  await page.fill('#palette-input', 'minecraft:spruce_planks');
  await page.locator('#palette-input').press('Enter');
  await page.locator('#swaps [data-swap-reset]').waitFor();
}

// A refresh downloads a new palette before it finishes looking up the swapped blocks.
async function saveDuringRefresh(page, source, dest) {
  await replaceOak(page);
  const save = page.locator('#swaps [data-swap-save]');
  assert.ok(await save.isEnabled());
  await page.evaluate(() => {
    const get = window.fetch;
    window.saves = [];
    window.fetch = async (...args) => {
      const url = String(args[0]);
      if (url.startsWith('api/file/save')) window.saves.push(JSON.parse(args[1].body).states);
      const response = await get(...args);
      if (url === 'api/state') return Response.json({ ...(await response.json()), nameRevision: 'new pack' });
      if (url.startsWith('api/block?') && !window.releaseBlock)
        await new Promise((resolve) => {
          window.releaseBlock = resolve;
        });
      return response;
    };
  });
  await page.waitForFunction(() => !!window.releaseBlock);
  assert.ok(await save.isDisabled());
  await save.evaluate((button) => {
    button.disabled = false;
    button.click();
    button.disabled = true;
  });
  assert.deepEqual(await page.evaluate(() => window.saves), []);
  assert.equal(existsSync(dest), false);
  await page.evaluate(() => window.releaseBlock());
  await page.locator('#overlay').waitFor({ state: 'hidden' });
  const before = page.url();
  await save.click();
  await page.waitForURL((url) => url.href !== before);
  await page.locator('#overlay').waitFor({ state: 'hidden' });
  assert.deepEqual(await page.evaluate(() => window.saves), [[[1, 'minecraft:spruce_planks', '']]]);
  assert.deepEqual(readFileSync(source), legacyPath('minecraft:oak_planks'));
  assert.deepEqual(gunzipSync(readFileSync(dest)), gunzipSync(legacyPath('minecraft:spruce_planks')));
}

// In a 1.16.5 file the path must keep its old ID even though the viewer draws dirt_path.
function legacyPath(planks) {
  const size = { x: 3, y: 1, z: 1 };
  return nbt({
    Version: 6,
    SubVersion: 1,
    MinecraftDataVersion: 2586,
    Metadata: { Name: 'Legacy path', RegionCount: 1, EnclosingSize: size, TotalBlocks: 3, TotalVolume: 3 },
    Regions: {
      Test: {
        Position: { x: 0, y: 0, z: 0 },
        Size: size,
        BlockStatePalette: [{ Name: 'minecraft:air' }, { Name: planks }, { Name: 'minecraft:grass_path' }],
        BlockStates: pack([1, 1, 2], 2),
        Entities: [],
        TileEntities: [],
        PendingBlockTicks: [],
        PendingFluidTicks: [],
      },
    },
  });
}

// Reset during a pack change must not redraw the old labels over the incoming view.
async function resetWhileNamesLoad(page) {
  await replaceOak(page);
  await page.evaluate(() => {
    const get = window.fetch;
    window.fetch = async (...args) => {
      if (args[0] === 'api/state')
        return Response.json({ ...(await (await get(...args)).json()), nameRevision: 'test' });
      if (!args[0].startsWith('api/names?')) return get(...args);
      await new Promise((resolve) => {
        window.releaseNames = resolve;
      });
      return Response.json({ names: { 'minecraft:oak_planks': 'Test pack oak' } });
    };
    window.restoreFetch = () => {
      window.fetch = get;
    };
  });
  await page.waitForFunction(() => !!window.releaseNames);
  await page.locator('#swaps [data-swap-reset]').click();
  await page.evaluate(() => window.releaseNames());
  const renamed = page.locator('.mat-row .m-name').filter({ hasText: 'Test pack oak' });
  await renamed.waitFor();
  await page.evaluate(() => window.restoreFetch());
  await renamed.waitFor({ state: 'detached' });
  await page.locator('#overlay').waitFor({ state: 'hidden' });
}

async function studioRoof(page, source, dest) {
  const initial = page.url();
  const mesher = page.workers().find((worker) => worker.url().endsWith('/mesher.js'));
  const key = (name) => page.keyboard.press(name);
  const enterRoof = async () => {
    await page.locator('#overlay').waitFor({ state: 'hidden' });
    await page.click('#studio-enter');
    await page.locator('#gl:focus').waitFor();
    // Clamp the keyboard cursor to the front left roof plank, regardless of where the pointer was.
    for (const k of ['ArrowLeft', 'ArrowLeft', 'PageUp', 'PageUp', 'PageUp', 'ArrowDown']) await key(k);
  };
  const selectRoof = async () => {
    await enterRoof();
    await key('Enter');
    await page.locator('[data-tool=corner]:visible').waitFor();
    await key('ControlOrMeta+k');
    await page.fill('#palette-input', 'oak');
    await page.keyboard.down('Escape');
    await page.keyboard.down('Escape');
    await page.keyboard.up('Escape');
    assert.ok(await page.locator('#gl:focus').count());
    assert.ok(await page.locator('[data-tool=corner]').isVisible());
    for (const k of ['ArrowRight', 'ArrowRight', 'ArrowUp', 'Shift+Enter']) await key(k);
  };
  const apply = page.locator('[data-tool=apply]');
  const cancel = page.locator('[data-tool=cancel]');
  const exit = page.locator('#st-header [data-action=exit]');
  const choose = async (block = 'spruce_planks') => {
    await page.focus('#gl');
    await page.keyboard.press('r');
    const input = page.locator('#palette-input');
    await input.fill(`minecraft:${block}`);
    await input.press('Enter');
  };
  const preview = async () => {
    await page.locator('[data-tool=apply]:enabled').waitFor();
    assert.ok(await page.locator('#st-header [data-action=undo]').isDisabled());
    assert.ok(await page.locator('#st-panel [data-action=review]').isDisabled());
  };
  await enterRoof();
  await key('ArrowRight');
  await key('Enter');
  await moveRoofPlank(page, source, preview, apply);
  await exit.click();
  await page.locator('#jump-mats').waitFor();
  await selectRoof();
  // Answer the block lookup before the slider's visibility arrives. Its old mesh
  // generation will be superseded, so the preview itself must report hidden matches.
  await page.evaluate(() => {
    const get = window.fetch;
    window.fetch = async (...args) => {
      if (args[0].startsWith('api/block?')) {
        window.fetch = get;
        await new Promise((resolve) => {
          window.releaseBlock = resolve;
        });
      }
      return get(...args);
    };
  });
  await choose();
  await page.waitForFunction(() => !!window.releaseBlock);
  await mesher.evaluate(() => {
    const post = self.postMessage;
    self.layer = Promise.withResolvers();
    self.postMessage = (message, ...args) => {
      if (!message.vis) return post.call(self, message, ...args);
      self.postMessage = post;
      self.layer.resolve();
    };
  });
  await page.fill('#st-layer', '0');
  await mesher.evaluate(() => self.layer.promise);
  await page.evaluate(() => window.releaseBlock());
  await preview();
  const counts = page.locator('.st-readout span');
  assert.match(await counts.textContent(), /6 (hidden|ausgeblendet)/);
  await cancel.click();
  await page.click('#st-modes [data-action=all]');
  await choose();
  await preview();
  assert.doesNotMatch(await counts.textContent(), /6 (hidden|ausgeblendet)/);

  // A failed Cancel can leave either the preview mesh or no mesh. Details must
  // never depend on that same failing draft, or expose the preview on a failed read.
  for (const dirty of [false, true]) {
    if (dirty) {
      await apply.click();
      await page.locator('[data-tool=replace]:enabled').waitFor();
      await choose('stone');
      await preview();
    }
    await mesher.evaluate((rollback) => {
      const chunk = self.chunk;
      let attempts = 0;
      self.chunk = (opts, ...args) => {
        if (opts.studio && (!rollback || ++attempts % 2)) throw Error('Draft unavailable');
        return chunk(opts, ...args);
      };
      self.restoreChunk = () => {
        self.chunk = chunk;
      };
    }, dirty);
    await cancel.click();
    await page.click('#toasts .error .t-close');
    assert.ok(await apply.isDisabled());
    assert.ok(await cancel.isEnabled());
    assert.ok(await page.locator('#st-panel [data-action=review]').isDisabled());
    await exit.click();
    if (dirty) {
      await page.locator('#st-dialog [data-action=close]').first().click();
      assert.ok(await cancel.isEnabled());
      await exit.click();
      await page.evaluate(() => {
        const get = window.fetch;
        window.fetch = (...args) => {
          if (!args[0].startsWith('api/view?')) return get(...args);
          window.fetch = get;
          return Promise.resolve(Response.json({ error: 'Unavailable' }, { status: 400 }));
        };
      });
      await page.click('[data-action=discard]');
      await page.locator('#overlay [data-go]').waitFor();
      assert.ok(await page.isDisabled('#act-export'));
      assert.equal(await page.locator('#jump-mats').count(), 0);
      await page.click('#overlay [data-go]');
    }
    await page.locator('#jump-mats').waitFor();
    await mesher.evaluate(() => self.restoreChunk());
    await selectRoof();
    await choose();
    await preview();
  }
  await apply.click();
  await page.click('#st-header [data-action=undo]');
  await page.click('#st-header [data-action=redo]');
  await page.locator('[data-tool=replace]:enabled').waitFor();
  // Put Review copy near the bottom, where a persistent write error used to swallow the retry click.
  const review = page.locator('#st-panel [data-action=review]');
  const win = await app.browserWindow(page);
  const size = await win.evaluate((w) => w.getContentSize());
  const height = await review.evaluate((button) => Math.ceil(button.getBoundingClientRect().bottom) + 32);
  await win.evaluate((w, h) => w.setContentSize(w.getContentSize()[0], h), height);
  await app.evaluate(
    ({ dialog }, filePath) => {
      dialog.showSaveDialog = async () => ({ canceled: false, filePath });
    },
    join(home, 'missing', 'roof.litematic'),
  );
  await review.click();
  await page.click('#st-dialog [data-action=save]');
  const closeError = page.locator('#toasts .error .t-close');
  await closeError.click({ trial: true });
  assert.equal(await page.locator('#st-status').getAttribute('data-tone'), 'error');
  assert.equal(await page.locator('#st-panel [data-action=reopen]').count(), 0);
  await page.keyboard.press('ControlOrMeta+k');
  await page.click('#palette-input');
  await page.keyboard.press('Escape');
  await closeError.waitFor();
  await app.evaluate(({ dialog }, filePath) => {
    dialog.showSaveDialog = async () => ({ canceled: false, filePath });
  }, dest);
  await review.click();
  assert.equal(await closeError.count(), 1);
  await page.click('#st-dialog [data-action=save]');
  const reopen = page.locator('#st-dialog [data-action=reopen]');
  await reopen.waitFor();
  assert.equal(page.url(), initial);
  assertPlankCopy(readFileSync(source), readFileSync(dest), [18, 19, 20, 21, 22, 23]);
  await reopen.click();
  await page.waitForURL((url) => url.href !== initial);
  await page.locator('#st-panel [data-action=review]:disabled').waitFor();
  await win.evaluate((w, [width, height]) => w.setContentSize(width, height), size);
}

async function moveRoofPlank(page, source, preview, apply) {
  const undo = page.locator('#st-header [data-action=undo]');
  const review = page.locator('#st-panel [data-action=review]');
  const original = readFileSync(source);
  const revision = hash('sha256', original);
  const requests = await page.evaluateHandle(() => {
    const get = window.fetch;
    const posts = [];
    window.fetch = (url, options) => {
      if (options?.method === 'POST' && url.startsWith('api/file/'))
        posts.push({ url, body: JSON.parse(options.body) });
      return get(url, options);
    };
    return { posts, get };
  });
  // The middle front plank (1,3,1) drops into air. Moving it back still requires both steps.
  const down = [[0, -1, 0], [22]];
  const up = [[0, 1, 0], [16]];
  const move = async (dy, steps, stored, cells) => {
    await page.click('[data-tool=move]');
    await page.fill('#st-move input[name=Y]', String(dy));
    await page.click('#st-move button[type=submit]');
    await page.waitForFunction(({ posts }) => posts.length, requests);
    const { url, body } = await requests.evaluate(({ posts }) => posts.shift());
    const { pathname, searchParams } = new URL(url, page.url());
    assert.equal(pathname, '/api/file/move');
    assert.equal(`#/file/${searchParams.get('id')}`, new URL(page.url()).hash);
    assert.equal(searchParams.get('modified'), String(HOUSE_MTIME_SECONDS * 1000));
    assert.deepEqual(body, { studio: true, revision, states: [], stored, cells, shifts: { steps, paint: [] } });
    await preview();
    await apply.click();
    await page.locator('#st-header [data-action=undo]:enabled').waitFor();
  };
  try {
    assert.ok(await undo.isDisabled());
    assert.ok(await review.isDisabled());
    await move(-1, [down], 2, [
      [1, 'minecraft:air', '', [22]],
      [0, 'minecraft:oak_planks', '', [16]],
    ]);
    assert.ok(await review.isEnabled());
    await move(1, [down, up], 0, []);
    assert.ok(await review.isDisabled());
    await undo.click();
    await page.locator('#st-header [data-action=redo]:enabled').waitFor();
    await review.click();
    assert.ok(await page.locator('#st-dialog [data-action=save]').isEnabled());
    await page.keyboard.press('Escape');
    await page.click('#st-header [data-action=redo]');
    await page.locator('#st-header [data-action=undo]:enabled').waitFor();
    assert.ok(await review.isDisabled());
    assert.deepEqual(await requests.evaluate(({ posts }) => posts), []);
    assert.deepEqual(readFileSync(source), original);
  } finally {
    await requests.evaluate(({ get }) => {
      window.fetch = get;
    });
    await requests.dispose();
  }
}

async function delayedOrderRecall(page) {
  await page.click('#layer-mode [data-mode=order]');
  await page.waitForFunction(() => +document.getElementById('layer-slider').max > 1);
  await page.locator('#layer-slider').fill('1');
  await page.click('#act-views');
  await page.fill('#view-name', 'Saved stage');
  await page.click('#view-save');
  const saved = page.locator('#view-list [aria-label="Saved stage"]');
  await saved.waitFor();

  // Reload without cached ranks. Let the real Order job finish only after Studio owns the view.
  await page.reload();
  await page.click('#act-views');
  await saved.evaluate((item) => {
    const post = Worker.prototype.postMessage;
    Worker.prototype.postMessage = function (message, ...args) {
      if (message.blocks && message.palette) {
        window.releaseOrder = () => post.call(this, message, ...args);
        return;
      }
      if (message.type === 'order') {
        Worker.prototype.postMessage = post;
        window.ranksReady = true;
      }
      post.call(this, message, ...args);
    };
    item.click();
  });
  await page.click('#studio-enter');
  await page.click('#studio-tools [data-tool=in]');
  await page.evaluate(() => window.releaseOrder());
  await page.waitForFunction(() => window.ranksReady);
  assert.equal(await page.getAttribute('#layer-mode [aria-checked=true]', 'data-mode'), 'all');

  // Cancel only the pending recall. The saved stage still works in Details.
  await page.click('#st-header [data-action=exit]');
  await page.click('#act-views');
  await saved.click();
  await page.locator('#layer-mode [data-mode=order][aria-checked=true]').waitFor();
  assert.equal(await page.inputValue('#layer-slider'), '1');
}
