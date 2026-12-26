// Run node web-dev/comparison.mjs [capture-directory [absolute-before-web-directory]] after npm ci --prefix web-dev and installing Chromium.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { chromium } from 'playwright-core';
import { sectionsBody, viewOf } from '../desktop/farm.js';
import { drawPng, openTable } from '../desktop/openlook.js';
import { compareSchematics } from '../src/client/resources/web/schematic-diff.js';
import { fromDense, sections, set } from '../src/client/resources/web/sections.js';

const web = new URL('../src/client/resources/web/', import.meta.url);
const shots = process.argv[2];
const size = [7, 2, 5];
const origin = [-3, 2, -2];
function circuit(revised) {
  const palette = ['air', 'stone', 'dirt', 'repeater', 'stone_bricks', 'redstone_lamp', 'redstone_block'].map((id) => ({
    id: `minecraft:${id}`,
  }));
  palette[3].properties = { delay: revised ? '4' : '1', facing: 'north', locked: 'false', powered: 'false' };
  const blocks = sections(size);
  for (let x = 0; x < 7; x++) for (let z = 0; z < 5; z++) set(blocks, x, 0, z, 4);
  set(blocks, 1, 1, 1, revised ? 2 : 1);
  set(blocks, 5, 1, 1, revised ? 1 : 2);
  set(blocks, 3, 1, 2, 3);
  set(blocks, 3, 1, 3, 5);
  set(blocks, revised ? 5 : 1, 1, 3, 6);
  return { size, origin, palette, blocks, entities: [], name: 'Clock' };
}
const original = circuit(false);
const revised = circuit(true);
function pair(ids) {
  const size = [2, 1, 1];
  return { ...revised, size, blocks: fromDense(size, Uint16Array.from(ids)) };
}
const result = compareSchematics(original, revised);
assert.deepEqual(result.totals, { added: 1, removed: 1, changed: 2, state: 1 });
const comparison = { baseline: 'Clock.litematic', candidate: 'Clock.litematic', origin, result };
const state = {
  app: true,
  comparison: true,
  inWorld: false,
  servers: [],
  look: 'open',
  files: [{ id: 'clock', name: 'Clock', modified: 1 }],
};

const browser = await chromium.launch({ args: ['--enable-unsafe-swiftshader'] });
try {
  const errors = [];
  async function run(lang, compare, sample = result, model = revised) {
    const view = viewOf(model, openTable(model.palette), 'clock', 1);
    const assets = compare || !process.argv[3] ? web : pathToFileURL(`${process.argv[3]}/`);
    const viewport = { width: sample.truncated ? 340 : 1280, height: 800 };
    const record = shots && compare && lang === 'en' && sample === result;
    const page = await browser.newPage({
      viewport,
      locale: lang,
      colorScheme: 'dark',
      recordVideo: record ? { dir: shots, size: viewport } : undefined,
    });
    page.setDefaultTimeout(7000);
    page.on('pageerror', (e) => errors.push(e.message));
    await page.route('**/*', (route) => {
      const path = new URL(route.request().url()).pathname;
      assert.equal(route.request().method(), 'GET');
      if (path === '/api/state') return route.fulfill({ json: state });
      if (path === '/api/view')
        return route.fulfill({ json: { ...view, comparison: { ...comparison, result: sample } } });
      if (path === '/api/view/sections') return route.fulfill({ body: sectionsBody(model) });
      if (path.startsWith('/api/')) return route.fulfill({ json: {} });
      if (path.startsWith('/tex/minecraft/'))
        return route.fulfill({ contentType: 'image/png', body: drawPng(path.slice(15, -4)) });
      if (path === '/') {
        const html = readFileSync(new URL('index.html', assets), 'utf8');
        return route.fulfill({
          contentType: 'text/html',
          body: compare ? html.replace('<html ', '<html data-comparison ') : html,
        });
      }
      return route.fulfill({ path: decodeURIComponent(new URL(path.slice(1), assets).pathname) });
    });
    await page.goto('http://localhost/#/file/clock');
    await page
      .locator(compare ? '.comparison' : '#inspector .facts')
      .waitFor()
      .catch(async (e) => {
        throw new Error([e.message, ...errors, await page.locator('#overlay').textContent()].join(' '));
      });
    await page.locator('#overlay').waitFor({ state: 'hidden' });
    const panel = page.locator('.comparison');
    const capture = async (name) => {
      if (!shots) return;
      await page.waitForTimeout(500);
      await page.screenshot({ path: join(shots, `${name}.png`) });
    };
    if (!compare) await capture('before');
    else if (sample.truncated) {
      const added = panel.locator('[data-kind=added]');
      const shown = sample.totals.added === 1 ? 0 : 1;
      assert.equal(await added.isDisabled(), shown === 0);
      assert.equal(
        await added.locator('span').textContent(),
        lang === 'en' ? `${shown} of ${sample.totals.added} shown` : `显示 ${shown}/${sample.totals.added} 处`,
      );
      assert.equal(await panel.locator('[data-kind=state] span').textContent(), '0');
      assert.ok(await panel.evaluate((el) => el.scrollWidth <= el.clientWidth));
      if (!shown) await capture(`limited-${lang}`);
    } else if (sample !== result) {
      assert.ok(await panel.locator('[role=alert]').isVisible());
      assert.doesNotMatch(await panel.textContent(), /No blocks changed/);
    } else {
      const zh = lang === 'zh-CN';
      const details = panel.locator('[role=status]');
      assert.match(await panel.textContent(), zh ? /原版/ : /Original/);
      assert.match(await panel.textContent(), zh ? /修订版/ : /Revised/);
      assert.equal(
        await page
          .locator('#sidebar, .topbar, #inspector, #layers')
          .evaluateAll((nodes) => nodes.some((n) => n.offsetWidth)),
        false,
      );
      await panel.locator('[data-fit]').click();
      await capture(zh ? 'after-zh' : 'after');
      await panel.locator('[data-kind=changed]').click();
      assert.match(await details.textContent(), /X -2 · Y 3 · Z -1/);
      if (record) await page.waitForTimeout(800);
      await panel.locator('[data-next]').click();
      assert.match(await details.textContent(), /X 2 · Y 3 · Z -1/);
      if (record) await page.waitForTimeout(800);
      await page.keyboard.press('Shift+n');
      assert.match(await details.textContent(), /X -2 · Y 3 · Z -1/);
      for (const kind of ['removed', 'added']) {
        await panel.locator(`[data-kind=${kind}]`).click();
        assert.match(await details.textContent(), zh ? /空气/ : /Air/);
        if (record) await page.waitForTimeout(750);
      }
      await panel.locator('[data-kind=state]').click();
      assert.deepEqual(await details.locator('dd strong').allTextContents(), ['delay=1', 'delay=4']);
      assert.ok(await panel.locator('[data-next]').isDisabled());
      await capture(zh ? 'delay-zh' : 'delay');
      await page.keyboard.press('Control+k');
      assert.ok(await page.locator('#palette').isHidden());
      if (record) await page.waitForTimeout(900);
    }
    await page.close();
  }
  if (shots) await run('en', false);
  for (const lang of ['en', 'zh-CN']) {
    await run(lang, true);
    for (const [before, after] of [
      [
        [0, 1],
        [1, 0],
      ],
      [
        [0, 0],
        [1, 1],
      ],
    ]) {
      const model = pair(after);
      await run(lang, true, compareSchematics(pair(before), model, { limit: 1 }), model);
    }
  }
  await run('en', true, compareSchematics({ ...original, incomplete: true }, revised));
  assert.deepEqual(errors, []);
} finally {
  await browser.close();
}
