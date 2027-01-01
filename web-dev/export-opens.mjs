// Opens an exported page of the website's fixtures from disk (file://, no server) in headless browsers and checks it
// works without Minecraft. Needs npm ci --prefix web-dev && web-dev/node_modules/.bin/playwright-core install
//   node web-dev/export-opens.mjs [--shots <dir>] [chromium|firefox|webkit ...]   (default: all that launch)
// CHROMIUM / FIREFOX / WEBKIT env vars point at other executables of those engines, such as an installed Chrome.
import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { buildPage } from '../src/client/resources/web/export.js';
import de from '../src/client/resources/web/locales/de.js';
import { cottage } from './cottage.mjs';
import { png } from './zip.mjs';

const WEB = new URL('../src/client/resources/web/', import.meta.url);
const FX = new URL('../website/fixtures/', import.meta.url);
const args = process.argv.slice(2);
const shots = args.includes('--shots') ? args.splice(args.indexOf('--shots'), 2)[1] : null;
const wanted = args.length ? args : ['chromium', 'firefox', 'webkit'];

const PNG = png(16, 16, [198, 128, 64], [80, 55, 35]);

/** An exported page of the website's shared cottage, with its captured surroundings, from the repo's own files. */
export async function fixturePage(opts = {}) {
  const view = JSON.parse(readFileSync(new URL('view-shared.json', FX), 'utf8'));
  const planks = 'minecraft:oak_planks';
  view.entities = [{ id: 'minecraft:item_frame', pos: [42.5, -58.5, 7.031], face: 3, items: [[planks, 1]] }];
  view.contents['37,-60,7'].push([1, 12, '', 'minecraft:block/oak_planks', planks]);
  return buildPage({
    read: async (f) => readFileSync(new URL(f, WEB), 'utf8'),
    readTex: async () => PNG, // Mojang's textures aren't in the repo, so every block gets the same stand-in
    view,
    name: 'Cottage <b>copy</b>',
    notes: 'Hopper line first.',
    version: '0.0.0-test',
    ...opts,
  });
}

/** Draws a panel again around the control with the focus, and returns what went wrong. */
async function redrawProblems(p) {
  await p.setContent('<div id="el"></div>');
  return p.evaluate(
    async (code) => {
      const { redraw } = await import(`data:text/javascript,${encodeURIComponent(code)}`);
      const wrong = [];
      const el = document.getElementById('el');
      const is = (want, what) => {
        const a = document.activeElement;
        const got = `${a.id}${a.localName === 'select' ? `=${a.value}` : ''}${a.ariaDisabled ? ' (disabled)' : ''}`;
        if (got !== want) wrong.push(`${what}, the focus is on ${JSON.stringify(got)}, not ${JSON.stringify(want)}`);
      };
      const pick = (v) =>
        `<select id="pick">${['a', 'b', 'c'].map((o) => `<option value="${o}"${o === v ? ' selected' : ''}>${o}</option>`).join('')}</select>`;
      redraw(el, pick('a'));
      document.getElementById('pick').focus();
      redraw(el, pick('b'));
      is('pick=b', 'after a dropdown changed');
      const buttons = (off) => `<input id="box"><button id="go" ${off}>Go</button><button id="stop">Stop</button>`;
      redraw(el, buttons(''));
      document.getElementById('go').focus();
      redraw(el, buttons('disabled'));
      is('go (disabled)', 'while a button works');
      redraw(el, buttons(''));
      is('go', 'after a button worked');
      redraw(el, buttons('').replace('id="go"', 'id="gone"'));
      is('', 'after a button went away');
      const rows = (ids) => ids.map((id) => `<div id="${id}" data-desc="${id}" tabindex="0">${id}</div>`).join('');
      redraw(el, rows(['one', 'two', 'three']));
      document.getElementById('two').focus();
      redraw(el, rows(['one', 'three']));
      is('three', 'after a row went away');
      for (const left of ['one', 'two']) {
        redraw(el, `<div data-desc="one" tabindex="0"><button data-expand="spot">2</button></div>${rows(['three'])}`);
        el.querySelector('button').focus();
        redraw(el, `<div id="${left}" data-desc="${left}" data-group="spot" tabindex="0"></div>${rows(['three'])}`);
        is(left, 'after a group shrank to one share');
      }
      return wrong;
    },
    readFileSync(new URL('redraw.js', WEB), 'utf8'),
  );
}

async function checkBlockReport(browser, dir) {
  const view = JSON.parse(readFileSync(new URL('view-selection.json', FX), 'utf8'));
  const ids = ['minecraft:candle', 'mod:a\tb', ...Array.from({ length: 8 }, (_, i) => `mod:id${i}`)];
  view.palette = [view.palette[0], ...ids.map((n, i) => ({ ...view.palette[1], n, p: i === 0 ? 'candles=4' : '' }))];
  view.unknown = ['minecraft:candle', 'mod:id7'];
  view.blocks = new Uint16Array([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 10]);
  view.size = [view.blocks.length, 1, 1];
  const file = join(dir, 'Block report.html');
  writeFileSync(file, (await fixturePage({ view })).html);
  const p = await browser.newPage({ locale: 'fr-FR' });
  await p.goto(pathToFileURL(file).href);
  const copy = p.locator('#copy-block-report');
  await copy.waitFor();
  const rows = [
    'minecraft:candle\t1\tBloc inconnu',
    'mod:a\\u0009b\t1',
    ...Array.from({ length: 7 }, (_, i) => `mod:id${i}\t1`),
    'mod:id7\t2\tBloc inconnu',
  ];
  const expected = [
    'Autres espaces de noms: mod',
    'Les espaces de noms seuls ne précisent pas les mods ni les versions nécessaires.',
    '',
    ...rows,
  ].join('\n');
  assert.deepEqual(
    await p.locator('.report-row > span:first-child').allTextContents(),
    rows.slice(0, 8).map((row) => row.split('\t')[0]),
  );
  assert.equal(await p.locator('.report-row .num').first().textContent(), '1');
  assert.equal(await p.locator('.report-row [role=img]').getAttribute('aria-label'), 'Bloc inconnu');
  assert.equal(await p.locator('.facts dt:text-is("Blocs inconnus") + dd').textContent(), '3');
  assert.equal(await p.locator('.block-report div.updated').textContent(), '2 de plus');
  await p.evaluate(() => {
    Object.defineProperty(navigator, 'clipboard', { value: { writeText: (text) => (window.copied = text) } });
  });
  await copy.click();
  assert.equal(await p.evaluate(() => window.copied), expected);
  await p.evaluate(() => {
    navigator.clipboard.writeText = undefined;
  });
  await copy.click();
  const field = p.locator('#block-report-text');
  await field.waitFor();
  assert.equal(await field.inputValue(), expected);
  assert.deepEqual(await field.evaluate((el) => [el.selectionStart, el.selectionEnd]), [0, expected.length]);
  await p.close();
}

async function checkMaterialLabels(browser, dir) {
  const view = JSON.parse(readFileSync(new URL('view-selection.json', FX), 'utf8'));
  const ids = ['minecraft:waxed_weathered_cut_copper_slab', 'minecraft:waxed_weathered_cut_copper_stairs'];
  view.palette = [view.palette[0], ...ids.map((n) => ({ ...view.palette[1], n, p: '' }))];
  view.blocks = new Uint16Array([1, 2]);
  view.size = [2, 1, 1];
  const file = join(dir, 'Copper.html');
  writeFileSync(file, (await fixturePage({ view })).html);
  const p = await browser.newPage({ viewport: { width: 320, height: 740 }, hasTouch: true, locale: 'en-US' });
  await p.goto(pathToFileURL(file).href);
  await p.tap('#toggle-inspector');
  await p.tap('#jump-mats');
  const rows = p.locator('.mat[data-mat]');
  assert.deepEqual(await rows.locator('.m-name').evaluateAll((names) => names.map((el) => el.firstChild.textContent)), [
    'Waxed Weathered Cut Copper Slab',
    'Waxed Weathered Cut Copper Stairs',
  ]);
  assert.deepEqual(await rows.locator('.m-sub').allTextContents(), ids);
  assert.deepEqual(await rows.locator('.m-count').allTextContents(), ['1', '1']);
  for (const label of await rows.locator('.m-name, .m-sub, .m-count').all()) {
    const fits = await label.evaluate(
      (el) => el.clientWidth > 0 && el.scrollWidth <= el.clientWidth && el.getBoundingClientRect().right <= innerWidth,
    );
    assert.ok(fits, await label.textContent());
  }
  await rows.first().tap();
  assert.equal(await rows.first().getAttribute('aria-pressed'), 'true');
  await p.keyboard.press('Escape');
  assert.equal(await rows.first().getAttribute('aria-pressed'), 'false');
  assert.equal(await p.locator('[data-isolation]').count(), 0);
  const inspector = p.locator('#toggle-inspector');
  assert.equal(await inspector.getAttribute('aria-pressed'), 'true');
  await rows.last().press('Enter');
  await p.focus('#mat-filter');
  await p.keyboard.press('Escape');
  assert.equal(await rows.last().getAttribute('aria-pressed'), 'true');
  assert.equal(await inspector.getAttribute('aria-pressed'), 'true');
  await p.keyboard.press('Escape');
  assert.equal(await rows.last().getAttribute('aria-pressed'), 'false');
  assert.equal(await inspector.getAttribute('aria-pressed'), 'true');
  await p.keyboard.press('Escape');
  assert.equal(await inspector.getAttribute('aria-pressed'), 'false');
  await p.close();
}

async function checkExportTicks(browser, dir) {
  const { palette, tex } = JSON.parse(readFileSync(new URL('view-selection.json', FX), 'utf8'));
  const oak = palette.findIndex((e) => e.n === 'minecraft:oak_planks');
  const build = (size) => {
    const blocks = new Uint16Array(size.reduce((a, b) => a * b)).fill(oak);
    return fixturePage({ view: { palette, tex, size, blocks } });
  };
  const column = await build([1, 3, 1]);
  const file = join(dir, 'Planks.html');
  const p = await browser.newPage({ locale: 'en-US' });
  const tick = p.locator('[data-tick="block|minecraft:oak_planks"]');
  const warning = p.getByText('Saved checkmarks are unavailable. Check your browser’s storage settings.');
  async function open(page, count) {
    writeFileSync(file, page.html);
    await p.goto(pathToFileURL(file).href);
    assert.equal(await p.textContent('.mat-row .m-count'), String(count));
  }
  await open(column, 3);
  assert.equal(await warning.count(), 0);
  await tick.check();
  await open(await build([18, 1, 1]), 18);
  assert.equal(await tick.isChecked(), false, 'a same-named replacement inherited the column tick');
  await p.check('#mat-hide');
  assert.ok(await tick.isVisible());
  await open(await build([1, 3, 1]), 3);
  assert.equal(await tick.isChecked(), false, 'a fresh export inherited an earlier tick');
  await open(column, 3);
  assert.ok(await tick.isChecked(), 'reopening the original export lost its tick');
  await p.addInitScript(() => {
    const storage = Object.getOwnPropertyDescriptor(window, 'localStorage');
    window.restoreStorage = () => Object.defineProperty(window, 'localStorage', storage);
    Object.defineProperty(window, 'localStorage', {
      configurable: true,
      get() {
        throw new DOMException('Blocked', 'SecurityError');
      },
    });
  });
  await p.reload();
  await tick.waitFor();
  assert.equal(await tick.isChecked(), false);
  await p.check('#mat-hide');
  assert.ok(await tick.isVisible());
  assert.ok(await warning.isVisible(), 'the export did not explain that saved checkmarks were unavailable');
  await p.evaluate(() => {
    window.restoreStorage();
  });
  await p.uncheck('#mat-hide');
  assert.ok(await tick.isChecked(), 'restoring storage should reveal the previously saved check');
  assert.equal(await warning.count(), 0);
  await p.close();
}

async function checkTranslatedMaterials(p) {
  // This file has one translated label. The other labels need recovery without contacting a server.
  await p.click('#name-settings');
  const link = p.locator('#names-help a');
  assert.equal(new URL(await link.getAttribute('href')).hostname, 'resources.download.minecraft.net');
  assert.equal(await link.getAttribute('rel'), 'noopener noreferrer');
  const chooser = p.waitForEvent('filechooser');
  await p.click('#pick-names');
  await (await chooser).setFiles({ name: 'de_de.json', mimeType: 'application/json', buffer: Buffer.from('{}') });
  await p.locator('#names-help [role=alert]').waitFor();
  await p.click('#close-settings');
  for (const query of ['Eichenholz', 'oak planks', 'oak_planks', 'minecraft:oak_planks']) {
    await p.fill('#mat-filter', query);
    const rows = await p.locator('#inspector .mat-row .m-name').allTextContents();
    assert.equal(rows.length, 3, query);
    assert.ok(
      rows.every((row) => row.startsWith('Eichenholzbretter')),
      query,
    );
  }
  await p.fill('#mat-filter', '');
}

async function checkTranslatedViews(p) {
  const name = 'Überblick <b>A</b> & $& {name}';
  assert.equal(await p.getAttribute('html', 'lang'), 'de');
  const bookmark = p.locator('#act-views');
  assert.equal(await bookmark.getAttribute('aria-label'), de['Saved views']);
  assert.equal(await bookmark.getAttribute('data-tip'), de['Saved views']);
  await bookmark.click();
  assert.equal(await p.textContent('#view-menu strong'), de['Saved views']);
  assert.equal(await p.getAttribute('#view-name', 'placeholder'), de['View name']);
  await p.fill('#view-name', name);
  await p.getByRole('button', { name: de['Save view'], exact: true }).click();
  assert.equal(await p.textContent('#view-list .row-title'), name);
  const label = de['Remove {name}'].replace('{name}', () => name);
  const remove = p.getByRole('button', { name: label, exact: true });
  assert.equal(await remove.getAttribute('title'), label);
  await remove.click();
  assert.equal(await p.locator('#view-list .row-title').count(), 0);
  await p.keyboard.press('Escape');
}

async function check(name, browserType, executablePath) {
  // Headless Firefox on Linux has no GL at all, so under a virtual display (CI runs xvfb-run) it opens a window and
  // uses Mesa's software GL, which it would otherwise refuse.
  const browser = await browserType.launch({
    executablePath,
    headless: !(name === 'firefox' && process.platform === 'linux' && process.env.CI && process.env.DISPLAY),
    firefoxUserPrefs: { 'webgl.force-enabled': true },
  });
  const problems = [];
  const dir = mkdtempSync(join(tmpdir(), 'litescape-export-'));
  try {
    await checkBlockReport(browser, dir);
    await checkMaterialLabels(browser, dir);
    await checkExportTicks(browser, dir);
    problems.push(...(await redrawProblems(await browser.newPage())));
    const page = await fixturePage({
      swaps: [['minecraft:oak_planks', 'minecraft:spruce_planks']],
      readNames: async (code) => (code === 'de_de' ? { 'minecraft:oak_planks': 'Eichenholzbretter' } : null),
    });
    const file = join(dir, 'Cottage.html');
    writeFileSync(file, page.html);
    // Inside another site's frame the page has no storage and can't name its view in the address bar.
    const framed = await browser.newPage();
    framed.on('pageerror', (e) => problems.push(`in a sandboxed frame: ${e.message}`));
    const frame = join(dir, 'frame.html');
    writeFileSync(frame, '<iframe sandbox="allow-scripts" src="Cottage.html" width="900" height="600"></iframe>');
    await framed.goto(`file://${frame}`);
    await framed
      .frameLocator('iframe')
      .locator('#inspector .mat-tick')
      .first()
      .waitFor({ state: 'attached', timeout: 20000 })
      .catch(() => problems.push('in a sandboxed frame: the details panel stays empty'));
    await framed.close();
    for (const scheme of ['dark', 'light']) {
      // Light runs in German: the page picks the browser's language from the locales it carries.
      const locale = scheme === 'light' ? 'de-DE' : 'en-US';
      const ctx = await browser.newContext({ colorScheme: scheme, locale, viewport: { width: 1280, height: 800 } });
      const p = await ctx.newPage();
      p.on('pageerror', (e) => problems.push(`${scheme}: ${e.message}`));
      p.on('console', (m) => m.type() === 'error' && problems.push(`${scheme}: console: ${m.text()}`));
      // It opens from disk with nothing to fetch: any request beyond the file itself would fail for whoever gets it.
      p.on(
        'request',
        (r) =>
          r.url() !== `file://${file}` &&
          !/^(data|blob):/.test(r.url()) &&
          problems.push(`${scheme}: loads ${r.url()}`),
      );
      await p.goto(`file://${file}`);
      try {
        await p.waitForSelector('#inspector .mat', { timeout: 20000 });
      } catch (e) {
        throw new Error([e.message.split('\n')[0], ...problems].join('\n  '));
      }
      await p.waitForFunction(() => document.getElementById('overlay').hidden, null, { timeout: 20000 });
      await cottage(p);
      if (scheme === 'dark') {
        const samples = await p.evaluate(async () => {
          const stage = document.getElementById('stage');
          const app = document.getElementById('app');
          const sidebar = document.getElementById('sidebar');
          const canvas = document.getElementById('gl');
          const gl = canvas.getContext('webgl2');
          const pixel = new Uint8Array(4);
          const widths = [];
          const zoomEdges = [];
          let zooming = false;
          let previous = canvas.width;
          // Sample after the viewer's resize observer, before paint. Only a reset buffer is transparent.
          const observer = new ResizeObserver(() => {
            if (zooming) {
              zoomEdges.push(sidebar.getBoundingClientRect().left);
              return;
            }
            if (canvas.width === previous) return;
            previous = canvas.width;
            gl.readPixels(canvas.width >> 1, canvas.height >> 1, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, pixel);
            widths.push({ width: canvas.width, alpha: pixel[3] });
          });
          observer.observe(stage);
          const settle = async () => {
            await Promise.all(app.getAnimations().map((a) => a.finished));
            await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)));
          };
          for (let i = 0; i < 2; i++) {
            document.getElementById('toggle-sidebar').click();
            await settle();
          }
          // The Mac app reserves twice as much room for the window controls at 50% zoom.
          zooming = true;
          app.style.setProperty('--mac-inset', '168px');
          await settle();
          app.style.removeProperty('--mac-inset');
          await settle();
          observer.disconnect();
          return { widths, zoomEdges };
        });
        assert.ok(
          samples.widths.length >= 2 && samples.widths.every(({ alpha }) => alpha === 255),
          `Sidebar frames: ${JSON.stringify(samples)}`,
        );
        assert.ok(
          samples.zoomEdges.length >= 2 && samples.zoomEdges.every((x) => Math.abs(x) < 1),
          `Sidebar left edge during zoom: ${samples.zoomEdges}`,
        );
        await assert.rejects(cottage(p, '#gl { opacity: 0 !important }'), /Missing cottage detail/);
        await assert.rejects(
          cottage(p, '#gl { clip-path: inset(0 calc(50% + var(--inset) / 2) 0 0) !important }'),
          /Missing cottage detail/,
        );
      }
      const ui = await p.evaluate(() => {
        const shown = (id) => {
          const el = document.getElementById(id);
          return !!el && el.offsetParent !== null;
        };
        return {
          heading: document.querySelector('#inspector h3')?.textContent,
          swap: document.querySelector('#swaps .row-title')?.textContent,
          undo: !!document.querySelector('#swaps [data-unswap], [data-swap-reset]'),
          title: document.title,
          crumbs: document.getElementById('crumbs').textContent,
          notes: document.querySelector('#notes .notes')?.textContent,
          facts: [...document.querySelectorAll('.facts dt')].map((d) => d.textContent),
          tabs: !!document.querySelector('#inspector [role=tab]'),
          live: ['act-shaders', 'act-export', 'conn'].filter(shown),
          foot: document.getElementById('foot').querySelector('a')?.href,
          keys: document.getElementById('set-keys').textContent,
          // Inside the closed Settings dialog nothing has a layout, so ask each element for its own display.
          notify: [...document.querySelectorAll('[data-page=notify], [data-page=phone]')].some(
            (el) => getComputedStyle(el).display !== 'none',
          ),
        };
      });
      // The swaps made before the export come first, read-only.
      const swaps = scheme === 'light' ? 'In dieser Ansicht ersetzt' : 'Replaced in this view';
      if (ui.heading !== swaps)
        problems.push(`${scheme}: the details panel starts with ${JSON.stringify(ui.heading)}, not ${swaps}`);
      const planks = scheme === 'light' ? 'Eichenholzbretter' : 'Oak Planks';
      if (ui.swap !== `${planks} → Spruce Planks`)
        problems.push(`${scheme}: the swap shows as ${JSON.stringify(ui.swap)}`);
      if (ui.undo) problems.push(`${scheme}: the swaps can be undone, but the page holds only the swapped blocks`);
      if (ui.title !== 'Cottage <b>copy</b> · Litescape') problems.push(`title is ${JSON.stringify(ui.title)}`);
      if (ui.crumbs !== 'Cottage <b>copy</b>') problems.push(`the top bar says ${JSON.stringify(ui.crumbs)}`);
      if (ui.notes !== 'Hopper line first.') problems.push("the notes don't show");
      if (ui.facts.some((f) => /Origin|Ursprung/.test(f)))
        problems.push('the overview shows an origin without coordinates');
      if (ui.tabs) problems.push('the details panel has a Shaders tab');
      if (ui.live.length) problems.push(`shown though they need Minecraft: ${ui.live.join(', ')}`);
      if (!ui.foot?.startsWith('https://')) problems.push('no link to Litescape in the sidebar');
      if (ui.notify) problems.push('Settings has a Notifications or phone page, which need Minecraft');
      // Shaders, build progress and moving between views need Minecraft or more than one view.
      if (scheme === 'dark' && /Shaders|ghosts|Next problem|between views/.test(ui.keys))
        problems.push(`the shortcut list has keys that do nothing here: ${ui.keys}`);
      if (shots) {
        mkdirSync(shots, { recursive: true });
        await p.screenshot({ path: join(shots, `${name}-${scheme}.png`) });
      }
      if (scheme === 'light') {
        await checkTranslatedViews(p);
        await checkTranslatedMaterials(p);
      }
      for (const [from, key, to] of [
        ['jump-mats', 'Enter', 'materials'],
        ['back-mats', 'Space', 'jump-mats'],
      ]) {
        await p.press(`#${from}`, key);
        const visible = await p.evaluate((id) => {
          const target = document.getElementById(id);
          const panel = document.getElementById('inspector').getBoundingClientRect();
          const rect = target.getBoundingClientRect();
          return target === document.activeElement && rect.top >= panel.top && rect.bottom <= panel.bottom;
        }, to);
        if (!visible) problems.push(`${scheme}: pressing ${key} on ${from} should show and focus ${to}`);
      }
      if (scheme === 'dark') {
        // The box itself has to survive typing: one drawn again loses the focus in Chromium and breaks IME composition.
        const filter = await p.$('#mat-filter');
        await filter.click();
        await p.keyboard.type('spruce');
        const typed = await filter.evaluate((el) => ({
          value: el.value,
          focused: el === document.activeElement,
          rows: [...document.querySelectorAll('#inspector .m-name')].map((r) => r.textContent),
        }));
        if (
          typed.value !== 'spruce' ||
          !typed.focused ||
          !typed.rows.length ||
          !typed.rows.every((r) => /spruce/i.test(r))
        )
          problems.push(`typing "spruce" into the materials filter gives ${JSON.stringify(typed)}`);
        await p.keyboard.press('Escape');
        // Using a control draws the panel again, and it keeps the focus even when its row moves.
        for (const [sel, key] of [
          ['#mat-items', 'Space'],
          ['.mat-tick', 'Space'],
          ['[data-mat]', 'Enter'],
        ]) {
          await p.focus(`#inspector ${sel}`);
          const was = await p.evaluate(() =>
            JSON.stringify([document.activeElement.id, document.activeElement.dataset]),
          );
          for (let twice = 0; twice < 2; twice++) await p.keyboard.press(key);
          const now = await p.evaluate(() =>
            JSON.stringify([document.activeElement.id, document.activeElement.dataset]),
          );
          if (now !== was) problems.push(`pressing ${key} on ${sel} moves the focus from ${was} to ${now}`);
        }
        await p.fill('#mat-filter', 'oak planks');
        const ticks = p.locator('.mat-tick');
        const selected = p.locator('.mat-row:has(.mat-tick:checked)');
        if ((await ticks.count()) !== 3)
          problems.push('expected oak planks as blocks, entity items and container contents');
        await ticks.first().check();
        await p.check('#mat-hide');
        if ((await ticks.count()) !== 2 || (await selected.count()))
          problems.push('gathering blocks also hides or checks matching items');
        await p.check('#mat-items');
        if (await ticks.count()) problems.push('hidden items still show in the filtered list');
        await p.uncheck('#mat-items');
        await p.locator('.mat-row').filter({ hasText: 'In containers' }).locator('.mat-tick').click();
        await p.uncheck('#mat-hide');
        await ticks.first().uncheck();
        await p.reload();
        await p.fill('#mat-filter', 'oak planks');
        const saved = await selected.allTextContents();
        if (saved.length !== 1 || !saved[0].includes('In containers'))
          problems.push('only the container tick should survive the reload');
        await p.fill('#mat-filter', '');
        // Hover the middle of the build: the card names the block at a position inside the 20×14×19 build.
        const box = await p.locator('#gl').boundingBox();
        let pos = null;
        let hoverY;
        for (let dy = 0; dy < 120 && !pos; dy += 12) {
          hoverY = box.y + box.height / 2 + dy;
          await p.mouse.move(box.x + box.width * 0.4, hoverY);
          await p.waitForTimeout(120);
          pos = await p.evaluate(() => {
            const h = document.getElementById('hover');
            return h.hidden ? null : h.querySelector('.hc-pos')?.textContent;
          });
        }
        const slide = (value) =>
          p.locator('#layer-slider').evaluate((slider, position) => {
            slider.value = position ?? slider.max;
            slider.dispatchEvent(new Event('input', { bubbles: true }));
          }, value);
        const xyz = pos?.split(',').map(Number);
        if (!xyz || xyz.some((v, k) => !(v >= 0 && v < [20, 14, 19][k])))
          problems.push(`hovering a block shows ${JSON.stringify(pos)}, not a position in the build`);
        else {
          // Returning to the same block must show the card again without rebuilding its contents.
          const position = await p.waitForSelector('#hover .hc-pos');
          await p.hover('#mat-filter');
          await p.waitForSelector('#hover', { state: 'hidden' });
          await p.mouse.move(box.x + box.width * 0.4, hoverY);
          await p.waitForSelector('#hover .hc-pos');
          if (!(await position.evaluate((node) => node.isConnected)))
            problems.push('returning to the same block replaced the hover card contents');
          await p.evaluate(
            (layer) => {
              document.querySelector('[data-mode=single]').click();
              const slider = document.getElementById('layer-slider');
              slider.value = layer;
              slider.dispatchEvent(new Event('input'));
            },
            xyz[1] === 0 ? 13 : 0,
          );
          await p.waitForFunction(
            (before) => document.querySelector('#hover:not([hidden]) .hc-pos')?.textContent !== before,
            pos,
          );
          await p.evaluate(() => document.querySelector('[data-mode=all]').click());
          await p.waitForFunction(
            (before) => document.querySelector('#hover:not([hidden]) .hc-pos')?.textContent === before,
            pos,
          );
          await p.focus('#act-measure');
          await p.keyboard.press('m');
          await p.waitForSelector('#hover .num');
          await p.keyboard.press('m');
          await p.waitForFunction(
            (before) => document.querySelector('#hover:not([hidden]) .hc-pos')?.textContent === before,
            pos,
          );
          await p.keyboard.press('m');
          const click = async () => {
            await p.mouse.down();
            await p.mouse.up();
          };
          await click();
          await p.keyboard.down('Shift');
          await p.waitForFunction((before) => {
            const hover = document.querySelector('#hover:not([hidden]) .num');
            return hover && hover.textContent !== before;
          }, pos);
          const front = await p.textContent('#hover .num');
          await click();
          await p.keyboard.up('Shift');
          const ends = await p.locator('.measure-end .num').allTextContents();
          const size = await p.textContent('.measure-size');
          if (ends[0] !== pos || ends[1] !== front || size.split(' × ').sort().join() !== '1,1,2')
            problems.push(`measuring ${pos} to ${front} shows ${ends.join(' to ')} spanning ${size}`);
          await click();
          if ((await p.locator('.measure-end').count()) !== 1) problems.push('a third click did not start over');
          await click();
          await p.setViewportSize({ width: 568, height: 320 });
          await p.click('[data-cam=on]');
          await p.waitForSelector('#measure-card.below-controls');
          const bounds = await p.locator('#measure-card').boundingBox();
          if (bounds.y + bounds.height > 320) problems.push('Blueprint clips the Measure card in landscape');
          await p.locator('.measure-end').nth(1).scrollIntoViewIfNeeded();
          const cubeReachable = await p.locator('#nav-cube').evaluate((cube) => {
            const { x, y, width, height } = cube.getBoundingClientRect();
            return cube.contains(document.elementFromPoint(x + width / 2, y + height / 2));
          });
          if (!cubeReachable) problems.push('Measure covers the view cube in landscape');
          await p.setViewportSize({ width: 320, height: 568 });
          await p.click('[data-mode=order]');
          await p.waitForSelector('#order-card .hc-title');
          const track = p.locator('#layer-slider');
          const start = await track.boundingBox();
          await slide(null);
          const end = await track.boundingBox();
          await slide('5');
          const details = p.locator('#order-card');
          await details.evaluate((el) => el.scrollTo(0, el.scrollHeight));
          await slide('3');
          if (await details.evaluate((el) => el.scrollTop))
            problems.push('Order kept the previous stage scroll offset');
          const middle = await track.boundingBox();
          for (const box of [middle, end]) {
            if (box.y !== start.y || box.height !== start.height) problems.push('Order stage details moved the slider');
          }
          await p.waitForSelector('#order-card .hc-sub:text("Stage 4 of")');
          await p.waitForFunction(() => {
            const rect = (id) => document.getElementById(id).getBoundingClientRect();
            const measure = rect('measure-card');
            return measure.height > 0 && measure.bottom <= rect('order-card').top;
          });
          await p.locator('.measure-end .num').nth(1).click({ trial: true });
          await p.click('[data-mode=all]');
          await p.locator('#measure-close').click({ trial: true });
          await p.keyboard.press('Escape');
          if (await p.isVisible('#measure-card')) problems.push('Escape left Measure on');
          await p.click('#toggle-sidebar');
          await p.click('#open-palette');
          await p.fill('#palette-input', 'Measure');
          await p.press('#palette-input', 'Enter');
          if (!(await p.isVisible('#measure-card')) || (await p.locator('.main').evaluate((el) => el.inert)))
            problems.push('choosing Measure from the sidebar left the view unavailable');
          await p.keyboard.press('Escape');
          await p.setViewportSize({ width: 1280, height: 800 });
          await p.click('[data-cam=""]');
        }
        await p.click('[data-mode=order]');
        await p.waitForSelector('#order-card:not([hidden])', { timeout: 20000 });
        await p.keyboard.press('ArrowUp');
        await p.waitForTimeout(300);
        const card = await p.textContent('#order-card');
        if (!card.trim()) problems.push('Order mode shows an empty card');
        if (await p.isVisible('#hover')) problems.push('the hover card returned after leaving the canvas');
        // Moving through the sidebar's rows isn't also the layer shortcut.
        await p.click('[data-mode=all]');
        await p.focus('#nav [data-desc]');
        await p.keyboard.press('ArrowDown');
        if (!(await p.isVisible('[data-mode=all][aria-checked=true]')))
          problems.push('an arrow key in the sidebar changes the layers shown');
        await p.focus('#open-palette');
        await p.keyboard.press('Enter');
        await p.focus('#pal-1');
        await p.keyboard.press('Escape');
        if (await p.isVisible('#palette')) problems.push('Escape on a search result leaves the palette open');
        else if (!(await p.evaluate(() => document.activeElement.id === 'open-palette')))
          problems.push("closing the palette doesn't give the focus back to what opened it");
        await p.keyboard.press('Shift+Slash');
        if (!(await p.isVisible('#palette-input:focus:placeholder-shown')) || !(await p.isVisible('#pal-0')))
          problems.push('? should open the palette with an empty, focused search and results');
        await p.keyboard.press('Shift+Slash');
        if ((await p.inputValue('#palette-input')) !== '?') problems.push("can't type ? in the open palette");
        await p.keyboard.press('Escape');
        const densityProblem = await p.evaluate(async () => {
          const canvas = document.getElementById('gl');
          const { width, height } = canvas.getBoundingClientRect();
          for (const ratio of [2, 3, 1.25, 1]) {
            Object.defineProperty(window, 'devicePixelRatio', { configurable: true, value: ratio });
            await new Promise(requestAnimationFrame);
            await new Promise(requestAnimationFrame);
            const scale = Math.min(ratio, 2);
            if (canvas.width !== Math.floor(width * scale) || canvas.height !== Math.floor(height * scale))
              return `at ${ratio}× the ${width}×${height} stage has a ${canvas.width}×${canvas.height} buffer`;
          }
        });
        if (densityProblem) problems.push(densityProblem);
        await p.click('[data-cam=on]');
        await p.click('[data-preset=front]');
        const front = '[data-preset=front][aria-checked=true]';
        await p.waitForSelector(front);
        const cube = await p.locator('#nav-cube').boundingBox();
        const x = cube.x + cube.width / 2;
        const y = cube.y + cube.height / 2;
        await p.mouse.move(x, y);
        await p.locator('#nav-cube').evaluate((el) => {
          el.addEventListener('gotpointercapture', (e) => e.target.releasePointerCapture(e.pointerId), { once: true });
        });
        await p.mouse.down();
        await p.mouse.move(x + 1, y);
        await p.mouse.move(x + 80, y, { steps: 8 });
        await p.mouse.up();
        if (!(await p.isVisible(front))) problems.push('losing cube capture left a drag active');
        await p.mouse.move(x, y);
        await p.mouse.down();
        await p.mouse.move(x + 80, y, { steps: 8 });
        await p.mouse.up();
        await p.waitForTimeout(500);
        if (await p.isVisible(front)) problems.push('dragging the cube snapped back to Front');
        await p.press('#nav-cube [data-side=front]', 'Enter');
        await p.waitForSelector(front);
        await p.click('[data-mode=single]');
        await slide('1');
        // At 50% zoom the Mac title bar keeps its physical height.
        const header = await p.addStyleTag({
          content: ':root { --mac-bar: 104px } .topbar { height: var(--mac-bar) }',
        });
        await p.click('#act-views');
        await p.waitForSelector('#view-name:focus');
        await p.click('#act-views');
        if (await p.isVisible('#view-menu')) problems.push('the bookmark leaves Saved views open');
        await header.evaluate((el) => el.remove());
        await p.keyboard.press('Enter');
        await p.waitForSelector('#view-name:focus');
        await p.keyboard.press('Escape');
        if (!(await p.isVisible('#act-views:focus'))) problems.push('Escape loses focus on the bookmark');
        await p.keyboard.press('Space');
        await p.fill('#view-name', 'Floor plan');
        await p.click('#view-save');
        await p.click('#view-list [aria-label=Rename]');
        await p.fill('#view-name', 'Top floor');
        await p.press('#view-name', 'Enter');
        await p.waitForSelector('#view-list [aria-label="Top floor"]');
        if (await p.isVisible('#view-list [title^=Copy]')) problems.push('a local file offers a share link');
        await p.keyboard.press('Escape');
        await p.click('[data-mode=order]');
        await slide(null);
        await p.click('#act-views');
        await p.fill('#view-name', 'Finished');
        await p.click('#view-save');
        await p.waitForSelector('#view-list [aria-label="Finished"]');
        await p.keyboard.press('Escape');
        await p.click('[data-cam=""]');
        // Both clicks run in the same task, before the saved Order view can get its first worker reply.
        for (const control of ['#act-fit', '#inspector [data-mat]']) {
          await p.reload();
          await p.click('#act-views');
          await p.locator('#view-list [aria-label="Finished"]').evaluate((item, selector) => {
            const post = Worker.prototype.postMessage;
            Worker.prototype.postMessage = function (message, ...args) {
              if (message.type === 'order') {
                Worker.prototype.postMessage = post;
                window.orderReady = true;
              }
              post.call(this, message, ...args);
            };
            item.click();
            document.querySelector(selector).click();
          }, control);
          await p.waitForFunction(() => window.orderReady);
          if (!(await p.isVisible('[data-mode=all][aria-checked=true]')))
            problems.push(`a delayed Order recall replaced the newer choice of ${control}`);
        }
        await p.reload();
        await p.setViewportSize({ width: 1440, height: 900 });
        await p.click('#act-views');
        await p.click('#view-list [aria-label="Top floor"]');
        if (
          !(await p.isVisible('[data-cam=on][aria-checked=true]')) ||
          !(await p.isVisible('[data-mode=single][aria-checked=true]')) ||
          (await p.inputValue('#layer-slider')) !== '1'
        )
          problems.push('the saved view lost its projection or layer after a reload');
        await p.click('#act-views');
        await p.click('#view-list [aria-label="Remove Top floor"]');
        if (!(await p.textContent('#view-list')).includes('End of build preview'))
          problems.push('the saved Order view should describe the preview');
        await p.click('#view-list [aria-label="Finished"]');
        await p.getByText('End of build preview', { exact: true }).waitFor();
        await p.click('#act-views');
        await p.click('#view-list [aria-label="Remove Finished"]');
        if (await p.isVisible('#view-list button')) problems.push('the removed view remains in the list');
        await p.fill('#view-name', 'Before refresh');
        await p.click('#view-save');
        await p.waitForSelector('#view-list [aria-label="Before refresh"]');
        await p.keyboard.press('Escape');
        // Deliver the last mesh reply just after a same-ID refresh starts, before the new textures are ready.
        await p.evaluate(() => {
          const post = Worker.prototype.postMessage;
          Worker.prototype.postMessage = function (message, ...args) {
            if (message.type === 'mesh') {
              Worker.prototype.postMessage = post;
              const receive = this.onmessage;
              this.onmessage = (event) => {
                if (event.data.seq === message.seq && event.data.done) {
                  this.onmessage = receive;
                  window.litescapeExport.view.origin[1]++;
                  document.getElementById('act-refresh').click();
                }
                receive(event);
              };
            }
            post.call(this, message, ...args);
          };
        });
        await p.click('[data-mode=single]');
        await p.waitForFunction(() => document.getElementById('layer-value').textContent === 'y 2');
        await p.click('#act-views');
        await p.waitForSelector('#view-save:enabled');
        if (await p.isVisible('#view-list button')) problems.push('the new revision shows the old build’s views');
      }
      await ctx.close();
    }
    return { problems, bytes: page.bytes };
  } finally {
    await browser.close();
    rmSync(dir, { recursive: true, force: true });
  }
}

const pw = await import('playwright-core');
let failed = false;
let ran = 0;
for (const name of wanted) {
  let result;
  try {
    result = await check(name, pw[name], process.env[name.toUpperCase()]);
  } catch (e) {
    if (/Executable doesn't exist|Failed to launch/.test(e.message) && !args.length) {
      console.log(`- ${name}: not installed, skipped`);
      continue;
    }
    result = { problems: [e.message] };
  }
  ran++;
  if (result.problems.length) {
    failed = true;
    console.log(`✖ ${name}:\n  ${result.problems.join('\n  ')}`);
  } else console.log(`✔ ${name}: the exported page (${(result.bytes / 1e3).toFixed(0)} kB) opens and works from disk`);
}
if (!ran) {
  console.log('No browser launched');
  failed = true;
}
process.exitCode = failed ? 1 : 0;
