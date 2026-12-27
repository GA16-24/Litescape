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
  const size = [ids.length, 1, 1];
  return { ...revised, size, blocks: fromDense(size, Uint16Array.from(ids)) };
}
function shell(id) {
  const size = [5, 5, 5];
  const blocks = fromDense(size, new Uint16Array(125).fill(1));
  for (const x of [2, 3]) set(blocks, x, 2, 2, id);
  return { ...revised, size, blocks };
}

async function framing(page) {
  for (const width of [1280, 760]) {
    await page.setViewportSize({ width, height: 800 });
    const result = await page.evaluate(() => {
      const { controls, camera, changeBox, resize, THREE } = window.viewer;
      resize();
      function panThen(button, target) {
        camera.position.copy(controls.target).add(new THREE.Vector3(0, 0, 140));
        controls.update();
        controls._pan(120, 0);
        document.querySelector(button).click();
        for (let i = 0; i < 60; i++) controls.update();
        return controls.target.distanceTo(target);
      }
      const next = panThen('[data-next]', changeBox.position);
      const fit = panThen('[data-fit]', new THREE.Vector3(32.5, -31.5, 32.5));
      camera.updateMatrixWorld();
      let edge = 0;
      for (const d of [0, 64])
        for (let i = 0; i < 8; i++) {
          const corner = new THREE.Vector3(d + (i & 1), -d + ((i >> 1) & 1), d + (i >> 2)).project(camera);
          edge = Math.max(edge, Math.abs(corner.x), Math.abs(corner.y));
        }
      return { next, fit, edge };
    });
    assert.ok(result.next < 1e-5 && result.fit < 1e-5 && result.edge < 1, JSON.stringify(result));
  }
}

// Look straight at two adjacent changes. Check the rendered symbols as well as the stored coordinates.
async function pickBoth(page, panel, capture, sample) {
  const points = await page.evaluate(() => {
    const { controls, camera, scene, drawScene, canvas, THREE } = window.viewer;
    camera.position.copy(controls.target).add(new THREE.Vector3(0, 0, 7));
    controls.update();
    const mesh = scene.children.find((m) => m.isInstancedMesh && m.userData.rows);
    const ctx = document.createElement('canvas').getContext('2d');
    ctx.canvas.width = canvas.clientWidth;
    ctx.canvas.height = canvas.clientHeight;
    function pixels(visible) {
      mesh.visible = visible;
      drawScene();
      ctx.drawImage(canvas, 0, 0, ctx.canvas.width, ctx.canvas.height);
      return ctx.getImageData(0, 0, ctx.canvas.width, ctx.canvas.height).data;
    }
    const hidden = pixels(false);
    const shown = pixels(true);
    return mesh.userData.rows.map(({ local }, i) => {
      const matrix = new THREE.Matrix4();
      mesh.getMatrixAt(i, matrix);
      const center = new THREE.Vector3(...local).addScalar(0.5);
      const error = new THREE.Vector3().setFromMatrixPosition(matrix).applyMatrix4(mesh.matrixWorld).distanceTo(center);
      const x = Math.round(((1 + center.project(camera).x) * canvas.clientWidth) / 2);
      const y = canvas.clientHeight / 2;
      const pos = (y * canvas.clientWidth + x) * 4;
      const visible = shown.slice(pos - 48, pos + 48).some((v, k) => Math.abs(v - hidden[pos - 48 + k]) > 30);
      return { x, y, error, visible };
    });
  });
  await capture(sample.changes[0].kind === 'removed' ? 'distant' : 'interior');
  for (const i of [1, 0]) {
    const { x, y, error, visible } = points[i];
    assert.ok(visible && !error, JSON.stringify(points));
    // The first click recenters the camera on the second block.
    await page.locator('#gl').click({ position: { x: i ? x : x - (points[1].x - x), y } });
    assert.match(await panel.locator('[role=status]').textContent(), new RegExp(`X ${sample.changes[i].x} ·`));
  }
}
// The front marker is entirely ahead of the near plane after the viewer fits this long build and focuses X 0.
async function clipped(page, panel, capture) {
  const canvas = page.locator('#gl');
  const selected = panel.locator('[role=status] .num');
  const first = 'X 0 · Y 0 · Z 0';
  assert.equal(await selected.textContent(), first);
  await canvas.click({ position: { x: 480, y: 400 } });
  assert.equal(await selected.textContent(), first);
  await capture('clipped');
  // At an angle the front face is 7.49 blocks deep but more than 8 blocks along the ray.
  for (const [near, far, visible] of [
    [8.6, 25, false],
    [0.1, 7, false],
    [0.1, 7.7, true],
  ]) {
    const position = await page.evaluate(
      ([near, far]) => {
        const { controls, camera, canvas, THREE, drawScene } = window.viewer;
        camera.position.set(4, 5.5, 17.5);
        controls.target.set(4, 5.5, 9.5);
        controls.update();
        camera.near = near;
        camera.far = far;
        camera.updateProjectionMatrix();
        drawScene();
        const { x } = new THREE.Vector3(7.5, 5.5, 9.5).project(camera);
        return { x: ((1 + x) * canvas.clientWidth) / 2, y: canvas.clientHeight / 2 };
      },
      [near, far],
    );
    await canvas.click({ position });
    assert.equal(await selected.textContent(), visible ? 'X 7 · Y 5 · Z 9' : first);
  }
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
  async function run(lang, compare, sample = result, model = revised, check) {
    const view = viewOf(model, openTable(model.palette), 'clock', 1);
    const assets = compare || !process.argv[3] ? web : pathToFileURL(`${process.argv[3]}/`);
    const viewport = { width: sample.truncated ? 340 : 1280, height: 800 };
    const record = shots && compare && !check && lang === 'en' && sample === result;
    const page = await browser.newPage({
      viewport,
      locale: lang,
      colorScheme: 'dark',
      recordVideo: record ? { dir: shots, size: viewport } : undefined,
    });
    page.setDefaultTimeout(7000);
    page.on('pageerror', (e) => errors.push(e.message));
    let failState = check === framing;
    await page.route('**/*', (route) => {
      const path = new URL(route.request().url()).pathname;
      assert.equal(route.request().method(), 'GET');
      if (path === '/api/state' && failState) {
        failState = false;
        return route.abort();
      }
      if (path === '/api/state') return route.fulfill({ json: state });
      if (check && path === '/app.js')
        return route.fulfill({
          contentType: 'text/javascript',
          body: `${readFileSync(new URL('app.js', web))}\nwindow.viewer = { controls, camera, changeBox, resize, scene, drawScene, canvas, THREE };`,
        });
      if (path === '/api/view')
        return route.fulfill({
          json: { ...view, comparison: { ...comparison, origin: model.origin, result: sample } },
        });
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
    if (check === framing) await page.getByRole('button', { name: 'Try again', exact: true }).click();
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
    if (check) await check(page, panel, capture, sample);
    else if (!compare) await capture('before');
    else if (sample.truncated) {
      const added = panel.locator('[data-kind=added]');
      const shown = sample.totals.added === 1 ? 0 : 1;
      assert.equal(await added.isDisabled(), shown === 0);
      if (!shown) assert.equal(await added.evaluate((el) => getComputedStyle(el).cursor), 'default');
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
    await run(lang, true, result, revised, async (page, panel, capture) => {
      await page.setViewportSize({ width: 340, height: 800 });
      for (const kind of ['changed', 'state']) {
        await panel.locator(`[data-kind=${kind}]`).click();
        if (kind === 'changed') await page.keyboard.press('n');
        const box = await panel.locator('[role=status]').boundingBox();
        assert.ok(box.y + box.height <= 800, JSON.stringify({ lang, kind, box }));
      }
      await capture(`narrow-${lang}`);
    });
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
  const long = { ...pair([1]), origin: [0, 0, 0], size: [1281, 6, 10] };
  long.blocks = sections(long.size);
  set(long.blocks, 0, 0, 0, 1);
  set(long.blocks, 7, 5, 9, 1);
  set(long.blocks, 1280, 0, 0, 1);
  for (const [before, after, check] of [
    [long, { ...pair([0]), origin: [0, 0, 0] }, clipped],
    [{ ...pair([1]), origin: [64, -64, 64] }, { ...pair([1]), origin: [0, 0, 0] }, framing],
    [shell(1), shell(2), pickBoth],
    [{ ...pair([1, 2]), origin: [-2000000000, 2, -2] }, { ...pair([0]), origin: [2000000000, 2, -2] }, pickBoth],
  ])
    await run('en', true, compareSchematics(before, after), after, check);
  assert.deepEqual(errors, []);
} finally {
  await browser.close();
}
