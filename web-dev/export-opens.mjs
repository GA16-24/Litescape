// Builds an exported web page from the website's fixtures with export.js, opens it from disk (file://, no server) in
// headless browsers and checks that it works: the build draws, the materials list fills in, hovering names a block
// at a position relative to the build, Order mode steps, and nothing that needs Minecraft shows. CI runs it on every
// change, so a viewer change that breaks exported pages fails there.
//   node web-dev/export-opens.mjs [--shots <dir>] [browser ...]
// Browsers: chromium, firefox, webkit (default: all that launch). Needs playwright-core and its browsers:
//   npm i --no-save playwright-core@1.62.0 && npx playwright-core install chromium firefox webkit
// CHROMIUM / FIREFOX / WEBKIT env vars point at other executables of those engines, such as an installed Chrome.
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { buildPage } from '../src/client/resources/web/export.js';

const WEB = new URL('../src/client/resources/web/', import.meta.url);
const FX = new URL('../website/fixtures/', import.meta.url);
const args = process.argv.slice(2);
const shots = args.includes('--shots') ? args.splice(args.indexOf('--shots'), 2)[1] : null;
const wanted = args.length ? args : ['chromium', 'firefox', 'webkit'];

/** An exported page of the website's shared cottage, with its captured surroundings, from the repo's own files. */
export async function fixturePage(opts = {}) {
  const view = JSON.parse(readFileSync(new URL('view-shared.json', FX), 'utf8'));
  return buildPage({
    read: async (f) => readFileSync(new URL(f, WEB), 'utf8'),
    readTex: async () => null, // Mojang's textures aren't in the repo; the page draws its stand-in for each
    view,
    name: 'Cottage <b>copy</b>',
    notes: 'Hopper line first.',
    version: '0.0.0-test',
    ...opts,
  });
}

async function check(name, browserType, executablePath) {
  const browser = await browserType.launch({ executablePath });
  const problems = [];
  try {
    const page = await fixturePage();
    const file = join(tmpdir(), `litescape-export-${process.pid}.html`);
    writeFileSync(file, page.html);
    for (const scheme of ['dark', 'light']) {
      const ctx = await browser.newContext({ colorScheme: scheme, viewport: { width: 1280, height: 800 } });
      const p = await ctx.newPage();
      p.on('pageerror', (e) => problems.push(`${scheme}: ${e.message}`));
      p.on('console', (m) => m.type() === 'error' && problems.push(`${scheme}: console: ${m.text()}`));
      await p.goto(`file://${file}`);
      await p.waitForSelector('#inspector .mat', { timeout: 20000 });
      await p.waitForFunction(() => document.getElementById('overlay').hidden, null, { timeout: 20000 });
      await p.waitForTimeout(500);
      const shot = await p.locator('#stage').screenshot();
      // Pixels that differ from the background colour in the stage's top-left corner.
      const drawn = await p.evaluate(async (png) => {
        const img = new Image();
        img.src = `data:image/png;base64,${png}`;
        await img.decode();
        const c = document.createElement('canvas');
        c.width = img.width;
        c.height = img.height;
        const g = c.getContext('2d');
        g.drawImage(img, 0, 0);
        const px = g.getImageData(0, 0, c.width, c.height).data;
        let n = 0;
        for (let i = 0; i < px.length; i += 4)
          n += Math.abs(px[i] - px[0]) + Math.abs(px[i + 1] - px[1]) + Math.abs(px[i + 2] - px[2]) > 30;
        return n / (px.length / 4);
      }, shot.toString('base64'));
      if (drawn < 0.05) problems.push(`${scheme}: the build covers only ${(drawn * 100).toFixed(1)}% of the view`);
      const ui = await p.evaluate(() => {
        const shown = (id) => {
          const el = document.getElementById(id);
          return !!el && el.offsetParent !== null;
        };
        return {
          title: document.title,
          crumbs: document.getElementById('crumbs').textContent,
          notes: document.querySelector('#notes .notes')?.textContent,
          facts: [...document.querySelectorAll('.facts dt')].map((d) => d.textContent),
          tabs: !!document.querySelector('#inspector [role=tab]'),
          live: ['act-shaders', 'act-export', 'conn'].filter(shown),
          foot: document.getElementById('foot').querySelector('a')?.href,
        };
      });
      if (ui.title !== 'Cottage <b>copy</b> · Litescape') problems.push(`title is ${JSON.stringify(ui.title)}`);
      if (ui.crumbs !== 'Cottage <b>copy</b>') problems.push(`the top bar says ${JSON.stringify(ui.crumbs)}`);
      if (ui.notes !== 'Hopper line first.') problems.push("the notes don't show");
      if (ui.facts.includes('Origin')) problems.push('the overview shows an origin without coordinates');
      if (ui.tabs) problems.push('the details panel has a Shaders tab');
      if (ui.live.length) problems.push(`shown though they need Minecraft: ${ui.live.join(', ')}`);
      if (!ui.foot?.startsWith('https://')) problems.push('no link to Litescape in the sidebar');
      if (shots) {
        mkdirSync(shots, { recursive: true });
        await p.screenshot({ path: join(shots, `${name}-${scheme}.png`) });
      }
      if (scheme === 'dark') {
        // Hover the middle of the build: the card names the block at a position inside the 20×14×19 build.
        const box = await p.locator('#gl').boundingBox();
        let pos = null;
        for (let dy = 0; dy < 120 && !pos; dy += 12) {
          await p.mouse.move(box.x + box.width * 0.4, box.y + box.height / 2 + dy);
          await p.waitForTimeout(120);
          pos = await p.evaluate(() => {
            const h = document.getElementById('hover');
            return h.hidden ? null : h.querySelector('.hc-pos')?.textContent;
          });
        }
        const xyz = pos?.split(',').map(Number);
        if (!xyz || xyz.some((v, k) => !(v >= 0 && v < [20, 14, 19][k])))
          problems.push(`hovering a block shows ${JSON.stringify(pos)}, not a position in the build`);
        await p.click('[data-mode=order]');
        await p.waitForSelector('#order-card:not([hidden])', { timeout: 20000 });
        await p.keyboard.press('ArrowUp');
        await p.waitForTimeout(300);
        const card = await p.textContent('#order-card');
        if (!card.trim()) problems.push('Order mode shows an empty card');
      }
      await ctx.close();
    }
    return { problems, bytes: page.bytes };
  } finally {
    await browser.close();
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
