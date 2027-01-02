// Opens the viewer in the open look in headless browsers, gives it a made-up game file, and checks that its textures show,
// that they're remembered and forgotten, and that nothing is sent anywhere. Run like export-opens.mjs:
//   node web-dev/own-textures.mjs [chromium|firefox|webkit ...]   (default: all that launch)
import { hash } from 'node:crypto';
import { readFileSync, rmSync } from 'node:fs';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { extname, join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { gunzipSync } from 'node:zlib';
import { overlap } from '../desktop/nbt-fixture.mjs';
import zh from '../src/client/resources/web/locales/zh-CN.js';
import { cottage as checkCottage } from './cottage.mjs';
import { png, zip } from './zip.mjs';

const WEB = new URL('../src/client/resources/web/', import.meta.url);
const wanted = process.argv.slice(2);
const view = JSON.parse(readFileSync(new URL('../website/fixtures/view-selection.json', import.meta.url), 'utf8'));
const types = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml' };
const GREY = png(16, 16, [160, 160, 160], [60, 60, 60]);
const PINK = png(32, 32, [255, 0, 200], [255, 255, 255]); // twice the size the view was recorded with
const NAMED = '<meta name="litescape-textures" content="Minecraft 26.3">'; // a page whose host says where its textures come from
const at = (id) => `assets/minecraft/textures/block/${id}.png`;
const JAR = {
  name: '26.3.jar',
  mimeType: 'application/java-archive',
  buffer: zip({ [at('oak_planks')]: PINK, [at('dirt')]: Buffer.from('not a picture') }),
};

let received = 0; // requests that carried data, as the server saw them
const server = createServer((req, res) => {
  const path = new URL(req.url, 'http://x').pathname;
  const pathname = path.startsWith('/demo/') ? path.slice('/demo'.length) : path;
  let body = 0;
  req.on('data', (d) => {
    body += d.length;
  });
  req.on('end', () => {
    if (body || req.method !== 'GET') received++;
    const send = (type, data) => res.writeHead(200, { 'Content-Type': type }).end(data);
    const json = (o) => send('application/json', JSON.stringify(o));
    if (pathname === '/api/state')
      return json({ app: true, look: 'open', inWorld: false, servers: [], files: [{ id: 'a', name: 'Cottage' }] });
    if (pathname === '/api/view') return json({ ...view, type: 'file', id: 'a' });
    if (path.startsWith('/demo/tex/') || (pathname.startsWith('/tex/') && pathname.endsWith('.png')))
      return send('image/png', GREY);
    try {
      if (pathname === '/files.html')
        return send(
          'text/html',
          readFileSync(new URL('index.html', WEB), 'utf8').replace('<head>', '$&<meta name="litescape-files">'),
        );
      if (pathname === '/named.html')
        return send('text/html', readFileSync(new URL('index.html', WEB), 'utf8').replace('<head>', `$&${NAMED}`));
      const file = pathname === '/' ? 'index.html' : pathname.slice(1);
      send(types[extname(file)], readFileSync(new URL(file, WEB)));
    } catch {
      res.writeHead(404).end('{}');
    }
  });
});
await new Promise((done) => server.listen(0, '127.0.0.1', done));
const ORIGIN = `http://127.0.0.1:${server.address().port}`;

async function checkDownloads(browser, expect) {
  for (const mobile of [false, true]) {
    const page = await browser.newPage({
      userAgent: mobile ? 'Mozilla/5.0 (Linux; Android 16) Mobile' : 'Mozilla/5.0 (Macintosh; Intel Mac OS X)',
      viewport: { width: mobile ? 320 : 1120, height: 760 },
    });
    page.setDefaultTimeout(5000);
    await page.route('**/*', (route) => {
      const { origin, pathname } = new URL(route.request().url());
      if (origin !== ORIGIN) return route.abort();
      const file = pathname.endsWith('/download') ? `${pathname}.html` : pathname;
      return route.fulfill({ path: join(import.meta.dirname, '../website/public', file) });
    });
    await page.addInitScript(() => Object.defineProperty(navigator, 'clipboard', { value: undefined }));
    await page.goto(`${ORIGIN}${mobile ? '/zh-cn' : ''}/download`);
    await page.waitForSelector('#installer');
    expect((await page.isVisible('#mac')) === !mobile, 'incorrect Mac recommendation');
    await page.press('[data-os="linux"]', 'Enter');
    await page.selectOption('#package', { label: 'RPM · ARM64' });
    await page.press('[data-os="linux"]', 'Enter');
    expect((await page.isVisible('#app')) === !mobile, 'installer offered on a phone or missing on desktop');
    expect((await page.getAttribute('#app', 'href')).endsWith('linux-aarch64.rpm'), 'wrong Linux package');
    if (mobile) {
      await page.click('#share');
      const manual = await page.inputValue('#choice input');
      expect(manual === (await page.getAttribute('#app', 'href')), 'copy fallback lost the package link');
    }
    await page.click('a[href="#jar"]');
    await page.selectOption('#game', '1.21.8');
    expect((await page.getAttribute('#mod', 'href')).endsWith('%2B1.21.6.jar'), 'wrong Fabric jar');
    expect((await page.isVisible('#copy-jar')) === mobile, 'wrong jar action');
    expect(await page.evaluate(() => document.body.scrollWidth <= innerWidth), 'download page overflows');
    await page.click('#language');
    await page.waitForURL(`${ORIGIN}${mobile ? '' : '/zh-cn'}/download#jar`);
    await page.route('**/downloads.json', (route) => route.fulfill({ status: 503 }));
    const failed = page.waitForResponse((r) => r.url().endsWith('/downloads.json') && r.status() === 503);
    await page.reload();
    await failed;
    expect(await page.isVisible('#fallback a'), 'missing release fallback');
    expect(await page.isVisible('#jar-fallback'), 'missing jar fallback');
    await page.close();
  }
}

async function checkChineseDemo(browser, expect) {
  const p = await browser.newPage({
    locale: 'en-US',
    viewport: { width: 1280, height: 900 },
    storageState: { cookies: [], origins: [{ origin: ORIGIN, localStorage: [{ name: 'litweb.lang', value: 'de' }] }] },
  });
  const site = join(import.meta.dirname, '../website');
  const fixtures = new Map([
    ['/demo/api/state', 'state'],
    ['/demo/api/view', 'view-shared'],
    ['/demo/api/status', 'status-shared'],
  ]);
  await p.route('**/*', (route) => {
    const { origin, pathname } = new URL(route.request().url());
    if (origin !== ORIGIN) return route.abort();
    const fixture = fixtures.get(pathname);
    if (fixture) return route.fulfill({ path: join(site, 'fixtures', `${fixture}.json`) });
    if (pathname.startsWith('/demo/')) return route.continue();
    const file = pathname === '/zh-cn/' ? 'zh-cn/index.html' : pathname;
    return route.fulfill({ path: join(site, 'public', file) });
  });
  p.setDefaultTimeout(20000);
  await p.goto(`${ORIGIN}/zh-cn/`);
  await p.locator('#stage').scrollIntoViewIfNeeded();
  await p.locator('#stage.ready .grab').click();
  const bookmark = p.frameLocator('#stage iframe').locator('#act-views');
  await bookmark.waitFor();
  const label = await bookmark.getAttribute('aria-label');
  expect(label === zh['Saved views'], `Chinese demo bookmark says "${label}"`);
  const language = await bookmark.evaluate(() => new URLSearchParams(location.search).get('lang'));
  expect(language === 'zh-CN', 'reloading the demo would lose its language');
  expect((await p.evaluate(() => localStorage.getItem('litweb.lang'))) === 'de', 'demo changed the saved language');
  expect(!(await p.frameLocator('#stage iframe').locator('.demo-notice').count()), 'duplicate notice in the embed');
  await p.goto(await p.locator('.frame-bar a').evaluate((a) => a.href));
  await p.locator('#chips .live').waitFor();
  expect((await p.textContent('#chips .live')) === zh.Simulated, 'demo progress says Live');
  expect((await p.textContent('#server-btn .row-sub')) === zh.Simulated, 'demo server says Connected');
  expect((await p.getAttribute('#conn', 'title')) === zh.Simulated, 'demo tooltip claims a Minecraft connection');
  await p.setViewportSize({ width: 320, height: 568 });
  const notice = p.locator('.demo-notice');
  expect((await notice.textContent()).includes('修改不会保存'), 'missing Chinese warning about temporary edits');
  await p.click('#toggle-sidebar');
  await p.locator('#server-btn').waitFor();
  expect(
    await notice.evaluate((el) => document.elementFromPoint(16, 8) === el && el.scrollWidth <= innerWidth),
    'the compact sidebar covers the notice or its text overflows',
  );
  expect((await p.evaluate(() => localStorage.getItem('litweb.lang'))) === 'de', 'full screen changed the language');
  await p.goto(`${ORIGIN}/demo/`);
  await notice.waitFor();
  expect((await notice.textContent()).includes('Aufgezeichnete Demo'), 'direct demo ignores the saved language');
  await p.close();
}

async function checkFileLanguage(browser, expect) {
  const p = await browser.newPage({ locale: 'en-US' });
  p.setDefaultTimeout(15000);
  await p.goto(`${ORIGIN}/files.html`);
  await p.click('#open-settings');
  await p.selectOption('#set-lang', 'zh-CN');
  await p.waitForSelector('html[lang="zh-CN"] [data-open-file]', { state: 'attached' });
  expect((await p.evaluate(() => localStorage.getItem('litweb.lang'))) === 'zh-CN', 'language was not saved');
  const hint = 'Litescape opens Litematica (.litematic), WorldEdit (.schem) and structure (.nbt) schematics.';
  const refuseFile = async (message) => {
    await p.evaluate(() => {
      const dataTransfer = new DataTransfer();
      dataTransfer.items.add(new File(['hello'], 'notes.txt'));
      window.dispatchEvent(new DragEvent('drop', { dataTransfer }));
    });
    await p.getByText(message, { exact: true }).waitFor();
  };
  await refuseFile(zh[hint]);
  await p.route('**/locales/zh-CN.js', (route) => route.abort());
  await p.reload();
  await p.waitForSelector('[data-open-file]', { state: 'attached' });
  expect((await p.inputValue('#set-lang')) === 'zh-CN', 'a missing dictionary changed the selected language');
  await refuseFile(hint);
  await p.close();
}

async function fileViewer(browser, expect) {
  const p = await browser.newPage({ locale: 'en-US', viewport: { width: 1280, height: 800 } });
  p.setDefaultTimeout(20000);
  p.on('pageerror', (e) => expect(false, e.message));
  // Observe the scene and the end of each export. Leave the copy bundled into the export untouched.
  await p.route(
    '**/app.js',
    (route) =>
      route.fulfill({
        contentType: 'text/javascript',
        body: `${readFileSync(new URL('app.js', WEB))}
          window.viewer = { S, chunkMeshes, open };
          const build = buildExport;
          buildExport = () => (window.building = build());`,
      }),
    { times: 1 },
  );
  const pick = async (button, name, buffer) => {
    const [chooser] = await Promise.all([p.waitForEvent('filechooser'), p.click(button)]);
    await chooser.setFiles({ name, buffer, mimeType: 'application/octet-stream' });
  };
  const ready = async () => {
    await p.waitForFunction(
      () => window.viewer.chunkMeshes.size && window.viewer.S.vis && document.getElementById('overlay').hidden,
    );
    expect(await p.isEnabled('#act-export'), 'the loaded file cannot be exported');
  };
  return { p, pick, ready };
}

// Hold the real worker reply for one read of the current file.
async function holdRead(p) {
  await p.evaluate(() => {
    const { S } = window.viewer;
    const send = Worker.prototype.postMessage;
    Worker.prototype.postMessage = function (...args) {
      if (args[0]?.id !== S.desc.id) return send.apply(this, args);
      Worker.prototype.postMessage = send;
      const receive = this.onmessage;
      this.onmessage = (event) => {
        if (event.data.view) window.release = () => receive.call(this, event);
        else receive.call(this, event);
      };
      send.apply(this, args);
    };
  });
}

async function checkFailedSwitch(browser, expect) {
  const { p, pick, ready } = await fileViewer(browser, expect);
  await p.goto(`${ORIGIN}/files.html`);
  const cottage = readFileSync(new URL('../src/gametest/resources/litescape/cottage.litematic', import.meta.url));
  await pick('#overlay [data-open-file]', 'Cottage.litematic', cottage);
  await ready();
  expect((await p.title()) === 'Cottage · Litescape', 'the first file did not open');

  await holdRead(p);
  await p.evaluate(() => {
    const { S, open } = window.viewer;
    window.reloading = open(S.desc, { force: true });
  });
  await p.waitForFunction(() => !!window.release);
  await pick('#open-file', 'Broken.litematic', Buffer.from('damaged'));
  const error = p.locator('#overlay').getByText("This file is damaged, or it isn't a schematic");
  await error.waitFor();
  await p.evaluate(() => {
    window.release();
    return window.reloading;
  });
  expect(await error.isVisible(), 'the late reply replaced the damaged file error');
  expect((await p.title()) === 'Broken · Litescape', 'the title kept the old name');
  expect((await p.textContent('#crumbs strong')) === 'Broken', 'the breadcrumb kept the old name');
  expect(!(await p.textContent('#inspector')), 'the old inspector survived the switch');
  expect(
    await p.evaluate(() => {
      const { S, chunkMeshes } = window.viewer;
      return !S.data && !S.vis && !chunkMeshes.size;
    }),
    'the failed file inherited blocks from the first file',
  );
  expect(await p.isDisabled('#act-export'), 'Export stayed enabled after the failed switch');
  await p.dispatchEvent('#act-export', 'click');
  expect(!(await p.isVisible('#export-dialog')), 'a stale export action opened the dialog');

  await pick('#overlay [data-open-file]', 'Broken.litematic', overlap());
  await ready();
  expect((await p.evaluate(() => window.viewer.S.data.size.join(','))) === '2,1,1', 'recovery showed the old build');
  await p.click('#act-export');
  await p.waitForSelector('#export-save:enabled');
  const [saved] = await Promise.all([p.waitForEvent('download'), p.click('#export-save')]);
  expect(saved.suggestedFilename() === 'Broken.html', 'the recovered export used the wrong filename');
  await p.close();
}

async function checkDenseReload(browser, expect) {
  const { p, ready } = await fileViewer(browser, expect);
  await p.goto(ORIGIN);
  await ready();
  const { x, y } = await checkCottage(p);
  await p.click('[data-pin-add]');
  await p.mouse.click(x, y);
  await p.fill('#pin-text', 'Keep the roof slab');
  const target = await p.evaluate(() => window.viewer.S.pinDraft.at);

  // A short reload must hide stale actions without losing the note being typed on this build.
  const blocks = Buffer.from(view.blocks, 'base64').subarray(0, -2).toString('base64');
  const interrupt = async () => {
    await p.route('**/api/view?*', (r) => r.fulfill({ json: { ...view, type: 'file', id: 'a', blocks } }), {
      times: 1,
    });
    await p.evaluate(() => window.viewer.open(window.viewer.S.desc, { force: true }));
    await p.locator('#overlay').getByText("Couldn't read Cottage.").waitFor();
  };
  const retry = '#overlay [data-go]';
  const note = p.locator('#pin-text');
  await note.evaluate((el) => el.setSelectionRange(14, 18, 'backward'));
  await interrupt();
  expect(!(await p.textContent('#inspector')), 'the rejected view kept stale controls');
  expect(await p.isDisabled('#act-export'), 'the rejected view could be exported');

  await p.press(retry, 'Enter');
  await ready();
  expect((await p.inputValue('#pin-text')) === 'Keep the roof slab', 'retry lost the draft note');
  const editing = await note.evaluate(
    (el) =>
      el === document.activeElement &&
      el.selectionStart === 14 &&
      el.selectionEnd === 18 &&
      el.selectionDirection === 'backward',
  );
  expect(editing, 'retry lost the selected word or its direction');
  if (editing) {
    await p.keyboard.type('tile');
    expect((await note.inputValue()) === 'Keep the roof tile', 'typing after retry replaced the wrong text');
  }

  await interrupt();
  await p.route(
    '**/api/view?*',
    async (route) => {
      await p.focus('#toggle-sidebar');
      await route.continue();
    },
    { times: 1 },
  );
  await p.click(retry);
  await ready();
  expect(
    await p.evaluate(() => document.activeElement.id === 'toggle-sidebar'),
    'retry took focus back from the sidebar',
  );

  await p.focus('[data-pin-save]');
  await interrupt();
  await p.click(retry);
  await ready();
  expect(
    !(await note.evaluate((el) => el === document.activeElement)),
    'retry focused a draft that was not being edited',
  );
  await p.click('[data-pin-save]');
  const saved = await p.evaluate(() => JSON.parse(localStorage.getItem('litweb.pins'))['file:a'][0]);
  expect(saved.at.join() === target.join() && saved.text === 'Keep the roof tile', 'retry changed the saved note');
  await p.close();
}

// The placement ID stays the same when its boxes move or it becomes a shared build.
async function checkPinDestination(browser, expect) {
  for (const change of ['move', 'share']) {
    const { p, ready } = await fileViewer(browser, expect);
    const state = fixture('state');
    const [placement] = state.placements;
    delete placement.sharedId;
    const [share] = state.shared;
    share.pins = [];
    const data = fixture('view-placement');
    const blocks = Buffer.from(data.blocks, 'base64').subarray(0, -2).toString('base64');
    let broken = false;
    await p.route('**/api/state', (r) => r.fulfill({ json: state }));
    await p.route('**/api/status?*', (r) => r.fulfill({ json: fixture('status-placement') }));
    await p.route('**/api/view?*', (r) => r.fulfill({ json: broken ? { ...data, blocks } : data }));
    await p.route('**/api/pins', (r) => {
      expect(false, 'retry posted the local note');
      return r.abort();
    });
    await p.goto(`${ORIGIN}/#/placement/${placement.id}`);
    await ready();
    const { x, y } = await checkCottage(p);
    await p.click('[data-pin-add]');
    await p.mouse.click(x, y);
    await p.fill('#pin-text', 'Local draft');
    broken = true;
    if (change === 'move') {
      placement.origin[0]++;
      placement.boxes[0][0]++;
      placement.boxes[0][3]++;
      data.origin[0]++;
    } else state.nameRevision = 1;
    const retry = p.locator('#overlay [data-go]');
    await retry.waitFor();
    broken = false;
    if (change === 'share') {
      const held = Promise.withResolvers();
      await p.route('**/api/view?*', (r) => held.resolve(r), { times: 1 });
      await retry.click();
      const request = await held.promise;
      placement.sharedId = share.id;
      await p.waitForFunction(() => window.viewer.S.api.placements[0].sharedId);
      await request.fulfill({ json: data });
    } else await retry.click();
    await ready();
    expect((await p.inputValue('#pin-text')) === 'Local draft', `${change} discarded the draft`);
    expect(await p.evaluate(() => document.activeElement.id !== 'pin-text'), `${change} refocused a different target`);
    await p.close();
  }
}

async function checkCanceledExport(browser, expect) {
  const { p, pick, ready } = await fileViewer(browser, expect);
  const next = overlap();
  await p.addInitScript(
    (key) => {
      localStorage.setItem('litweb.pins', JSON.stringify({ [key]: [{ at: [0, 0, 0], text: 'Hinge' }] }));
    },
    `file:Gate.litematic:${hash('sha256', next)}`,
  );
  const downloads = [];
  p.on('download', (d) => downloads.push(d.suggestedFilename()));
  await p.goto(`${ORIGIN}/files.html`);
  await pick('#overlay [data-open-file]', 'First.litematic', overlap({ x: 2, cap: 'minecraft:gold_block' }));
  await ready();
  await holdRead(p);
  await p.click('#act-export');
  await p.waitForFunction(() => !!window.release);
  await p.evaluate(() => {
    window.first = window.building;
    window.closedDialog = new Promise((done) =>
      document.querySelector('#export-dialog').addEventListener('close', done),
    );
  });
  await p.click('#export-dialog [value=cancel]');
  await p.evaluate(() => window.closedDialog);
  await pick('#open-file', 'Gate.litematic', next);
  await p.waitForFunction(() => window.viewer.S.data?.id.startsWith('Gate.litematic:'));
  await ready();
  await p.click('#act-export');
  await p.waitForSelector('#export-save:enabled');
  await p.evaluate(() => {
    window.release();
    return window.first;
  });
  expect(!downloads.length, 'canceling an export downloaded a file');

  // Rebuilding after the late reply exercises the cached blocks, even when the filename is correct.
  await p.click('#export-pins');
  await p.waitForSelector('#export-save:enabled');
  const [saved] = await Promise.all([p.waitForEvent('download'), p.click('#export-save')]);
  const html = readFileSync(await saved.path(), 'utf8');
  const data = /id="litescape-export">([^<]+)/.exec(html)[1];
  const { view, pins } = JSON.parse(gunzipSync(Buffer.from(data, 'base64')));
  const blocks = Buffer.from(view.blocks, 'base64');
  const at = (x) => view.palette[blocks.readUInt16LE(x * 2)].n;
  expect(downloads.join() === 'Gate.html' && view.name === 'Gate' && !pins.length, 'wrong export name, count or notes');
  expect(
    view.size.join() === '2,1,1' && at(0) === 'minecraft:oak_log' && at(1) === 'minecraft:stone',
    'the canceled export replaced the next build’s blocks',
  );
  await p.close();
}

async function checkReopenedExport(browser, expect) {
  const { p, pick, ready } = await fileViewer(browser, expect);
  const downloads = [];
  p.on('download', (d) => downloads.push(d.suggestedFilename()));
  await p.goto(`${ORIGIN}/files.html`);
  await pick('#overlay [data-open-file]', 'Gate.litematic', overlap());
  await ready();
  await p.focus('#act-export');
  await p.keyboard.press('Enter');
  await p.waitForSelector('#export-save:enabled');
  await holdRead(p);

  // Enter on Cancel returns focus to Export. Activate it again before the queued close event.
  await p.evaluate(() => {
    const dialog = document.getElementById('export-dialog');
    const opener = document.getElementById('act-export');
    opener.addEventListener('focus', () => queueMicrotask(() => opener.click()), { once: true });
    dialog.addEventListener('close', () => (window.reopened = dialog.open), { once: true });
  });
  await p.keyboard.press('Enter');
  await p.waitForFunction(() => window.reopened !== undefined && !!window.release);
  expect(await p.evaluate(() => window.reopened), 'the second export did not open before the first close event');
  await p.evaluate(() => {
    window.release();
    return window.building;
  });
  expect(!downloads.length, 'Cancel downloaded the first export');
  const enabled = await p.isEnabled('#export-save');
  expect(enabled, 'Save stayed disabled after the reopened export finished');
  if (enabled) {
    await Promise.all([p.waitForEvent('download'), p.click('#export-save')]);
    expect(downloads.join() === 'Gate.html', 'the reopened export did not save exactly one Gate.html');
  }
  await p.close();
}

async function checkSharedPlacement(browser, expect) {
  const { p, ready } = await fileViewer(browser, expect);
  const state = fixture('state');
  const [share] = state.shared;
  Object.assign(share, { mine: false, manage: false, answer: 'accepted', inGame: true });
  await p.route('**/api/state', (r) => r.fulfill({ json: state }));
  await p.route('**/api/view?*', (r) => r.fulfill({ json: fixture('view-shared') }));
  await p.route('**/api/status?*', (r) => r.fulfill({ json: fixture('status-shared') }));
  await p.route(`**/api/unload?id=${share.id}`, (r) => {
    share.inGame = false;
    return r.fulfill({ json: {} });
  });
  await p.route(`**/api/load?id=${share.id}`, (r) =>
    r.fulfill({ status: 403, json: { error: 'That schematic is no longer shared' } }),
  );
  await p.goto(`${ORIGIN}/#/shared/${share.id}`);
  await ready();
  const help = await p.locator('#inspector .panel:has(#load) p.updated').textContent();
  const remove = p.getByRole('button', { name: 'Remove from Litematica', exact: true });
  const load = p.getByRole('button', { name: 'Load in Litematica', exact: true });
  expect(/filename.*out of date/i.test(help), 'filename match needs a version caveat');
  expect(/access.*loading fails.*removed/i.test(help), 'missing warning about failed replacement');
  const first = await remove.textContent();
  await remove.click();
  expect(help.includes(`${first}, then ${await load.textContent()}`), 'wrong placement recovery steps');
  await load.click();
  await p.locator('.toast.error').getByText('That schematic is no longer shared').waitFor();
  expect((await load.isEnabled()) && !share.inGame, 'refused replacement appeared loaded');
  await p.close();
}

async function checkDesignerNotes(browser, expect) {
  const { p, ready } = await fileViewer(browser, expect);
  const state = fixture('state');
  const [share] = state.shared;
  share.notes = 'Water first';
  let pending = Promise.withResolvers();
  let writes = 0;
  await p.route('**/api/state', (r) => r.fulfill({ json: state }));
  await p.route('**/api/view?*', (r) => r.fulfill({ json: fixture('view-shared') }));
  await p.route('**/api/status?*', (r) => r.fulfill({ json: fixture('status-shared') }));
  await p.route('**/api/notes', (r) => {
    if (++writes === 1) return r.fulfill({ status: 403, json: { error: 'Write rejected' } });
    pending.resolve(r);
  });
  await p.goto(`${ORIGIN}/#/shared/${share.id}`);
  await ready();
  const notes = p.locator('#notes-edit');
  const save = p.locator('#save-notes');
  await notes.fill('Rails first');
  await save.click();
  await p.getByText('Write rejected', { exact: true }).waitFor();
  expect((await notes.inputValue()) === 'Rails first' && (await save.isEnabled()), 'rejected notes lost the draft');
  await p.click('.toast.error .t-close');
  await save.click();
  const route = await pending.promise;
  const body = route.request().postDataJSON();
  expect(body.id === share.id && body.notes === 'Rails first', 'wrong designer notes submitted');
  await notes.fill('Water first');
  expect(await save.isDisabled(), 'second save allowed during the write');
  share.notes = body.notes;
  await route.fulfill({ json: {} });
  await p.waitForFunction((id) => !window.viewer.S.busy.has(`notes:${id}`), share.id);
  await notes.blur();
  await p.waitForFunction((last) => window.viewer.S.stateAt > last, await p.evaluate(() => window.viewer.S.stateAt));
  expect((await notes.inputValue()) === 'Water first', 'the save reply replaced the newer edit');
  expect(await save.isEnabled(), 'the newer edit cannot be saved');
  expect(writes === 2, 'the viewer submitted the newer edit automatically');

  // Undo while a rejected save is pending. The next change by another builder should still appear.
  pending = Promise.withResolvers();
  await save.click();
  const retry = await pending.promise;
  expect(retry.request().postDataJSON().notes === 'Water first', 'the correction saved the wrong text');
  await notes.fill('Rails first');
  await retry.fulfill({ status: 403, json: { error: 'Write rejected' } });
  await p.getByText('Write rejected', { exact: true }).waitFor();
  await notes.blur();
  share.notes = 'Lights first';
  await p.waitForFunction(() => document.getElementById('notes-edit').value === 'Lights first');
  expect((await save.isDisabled()) && writes === 3, 'undo left a draft over another builder’s notes');

  // Saving with the keyboard must leave the original edit in the browser's undo history.
  pending = Promise.withResolvers();
  await notes.selectText();
  await p.keyboard.press('ArrowRight');
  await p.keyboard.press('Shift+Digit1');
  await p.keyboard.press('Tab');
  await Promise.all([p.waitForRequest('**/api/notes'), p.keyboard.press('Space')]);
  const saving = await pending.promise;
  expect(saving.request().postDataJSON().notes === 'Lights first!', 'the typed note was not submitted');
  expect(await save.evaluate((button) => button === document.activeElement), 'Save notes lost focus');
  await p.keyboard.press('Shift+Tab');
  expect(await notes.evaluate((box) => box === document.activeElement), 'Shift+Tab did not return to Notes');
  await notes.evaluate((box) => {
    box.addEventListener('input', (e) => (window.undo = e.isTrusted && e.inputType === 'historyUndo'), { once: true });
  });
  await p.keyboard.press('ControlOrMeta+z');
  expect(
    (await p.evaluate(() => window.undo)) && (await notes.inputValue()) === 'Lights first',
    'Save notes broke keyboard Undo',
  );
  share.notes = 'Lights first!';
  await saving.fulfill({ json: {} });
  await p.waitForFunction((id) => !window.viewer.S.busy.has(`notes:${id}`), share.id);
  await notes.blur();
  await p.waitForFunction((last) => window.viewer.S.stateAt > last, await p.evaluate(() => window.viewer.S.stateAt));
  expect(
    (await notes.inputValue()) === 'Lights first' && (await save.isEnabled()),
    'expected the undone draft after refresh',
  );
  expect(writes === 4, 'Undo submitted another save');
  await p.close();
}

async function checkPinSave(browser, expect) {
  const { p, ready } = await fileViewer(browser, expect);
  const state = fixture('state');
  const [share] = state.shared;
  share.pins = [];
  let writes = 0;
  let offline = false;
  await p.route('**/api/state', (r) => (offline ? r.abort() : r.fulfill({ json: state })));
  await p.route('**/api/view?*', (r) => r.fulfill({ json: fixture('view-placement') }));
  await p.route('**/api/status?*', (r) => r.fulfill({ json: fixture('status-placement') }));
  await p.route('**/api/pins', (r) => {
    if (++writes === 1) return r.fulfill({ status: 403, json: { error: 'Write rejected' } });
    const { id, pins } = r.request().postDataJSON();
    expect(id === share.id && pins.length === 1 && pins[0].text === 'Beam', 'wrong shared note');
    share.pins = pins;
    offline = true;
    return r.fulfill({ json: {} });
  });
  await p.goto(`${ORIGIN}/#/placement/${state.placements[0].id}`);
  await ready();
  const { x, y } = await checkCottage(p);
  await p.click('[data-pin-add]');
  await p.mouse.click(x, y);
  await p.fill('#pin-text', 'Beam');
  await p.click('[data-pin-save]');
  await p.getByText('Write rejected', { exact: true }).waitFor();
  expect((await p.inputValue('#pin-text')) === 'Beam', 'rejected write lost the draft');
  await p.click('.toast.error .t-close');
  await p.click('[data-pin-save]');
  await p.waitForFunction(() => !window.viewer.S.busy.has('pins'));
  expect(!(await p.locator('#pin-text, .toast.error').count()), 'accepted note offered for retry');
  expect(
    (await p.locator('#pins .pin-text').allTextContents()).join() === 'Beam',
    'accepted note missing before reconnect',
  );
  offline = false;
  await p.waitForFunction((last) => window.viewer.S.stateAt > last, await p.evaluate(() => window.viewer.S.stateAt));
  await p.locator('[data-pin-go="0"]').waitFor();
  expect(writes === 2 && (await p.locator('[data-pin-go]').count()) === 1, 'expected one note after reconnect');
  await p.close();
}

// Delay a shared deletion until the viewer is back on a placement with an unsaved draft.
async function checkHeldDraft(browser, expect) {
  const ctx = await browser.newContext({ locale: 'en-US' });
  const p = await ctx.newPage();
  const state = JSON.parse(readFileSync(new URL('../website/fixtures/state.json', import.meta.url)));
  const [placement] = state.placements;
  delete placement.sharedId;
  const [share] = state.shared;
  share.pins = [{ at: [1, 2, 3], text: 'Shared' }];
  await p.route('**/api/state', (route) => route.fulfill({ json: state }));
  const pending = Promise.withResolvers();
  await p.route('**/api/pins', (route) => pending.resolve(route));
  const key = `placement:${placement.id}`;
  await p.goto(`${ORIGIN}/#/placement/${placement.id}`);
  const write = (text) =>
    p.evaluate(
      ({ key, text }) => localStorage.setItem('litweb.pins', JSON.stringify({ [key]: [{ at: [1, 2, 3], text }] })),
      { key, text },
    );
  await write('Saved');
  await p.reload();
  await p.click('[data-pin-edit="0"]');
  await p.fill('#pin-text', 'Draft');
  const keptDraft = await p.locator('#pin-text').evaluate((input, key) => {
    for (const [name, flag, value] of [
      ['Escape', 'isComposing', true],
      ['Enter', 'keyCode', 229],
    ]) {
      const event = new KeyboardEvent('keydown', { key: name, bubbles: true, cancelable: true });
      Object.defineProperty(event, flag, { value });
      if (!input.dispatchEvent(event) || !input.isConnected || input.value !== 'Draft') return false;
    }
    return JSON.parse(localStorage.getItem('litweb.pins'))[key][0].text === 'Saved';
  }, key);
  if (!keptDraft) throw new Error('an IME key canceled or saved the note draft');
  await write('Changed elsewhere');
  await p.click('[data-pin-save]');
  const warning = p.getByText('Local notes and ticks may be lost on reload.', { exact: true });
  await warning.waitFor();
  await p.evaluate((id) => {
    location.hash = `#/shared/${id}`;
  }, share.id);
  await p.locator('#pins .pin-text', { hasText: 'Shared' }).waitFor();
  // The placement's draft still belongs to this window even while another build is open.
  const other = await ctx.newPage();
  await other.goto(`${ORIGIN}/api/state`);
  await other.evaluate(() => localStorage.setItem('litweb.lang', 'de'));
  await p.waitForSelector('#lang-pending:not([hidden])', { state: 'attached', timeout: 5000 });
  await p.bringToFront();
  await p.click('#open-settings');
  expect(await p.isDisabled('#reload-lang'), 'a language change could discard the hidden draft');
  await p.click('#close-settings');
  await p.click('[data-pin-del="0"]');
  await p.evaluate((id) => {
    location.hash = `#/placement/${id}`;
  }, placement.id);
  await p.waitForSelector('[data-pin-save]:disabled');
  share.pins = [];
  await (await pending.promise).fulfill({ json: {} });
  await p.waitForSelector('[data-pin-del="0"]:enabled');
  expect(
    (await p.evaluate(() => document.getElementById('pin-text')?.value)) === 'Draft',
    'a shared save cleared a different draft',
  );
  expect((await warning.count()) === 1, 'a shared save cleared a different warning');
  await p.click('[data-pin-cancel]');
  await p.click('#open-settings');
  expect(await p.isEnabled('#reload-lang'), 'reload stayed blocked after dismissing the draft');
  await ctx.close();
}

const fixture = (name) => JSON.parse(readFileSync(new URL(`../website/fixtures/${name}.json`, import.meta.url)));

async function watchPlacement(p, view) {
  await p.route('**/api/state', (r) => r.fulfill({ json: fixture('state') }));
  await p.route('**/api/view?*', (r) => r.fulfill({ json: view }));
  await p.addInitScript(() => {
    localStorage.setItem('litweb.notify', JSON.stringify({ done: true }));
    Object.defineProperty(window, 'Notification', {
      value: class {
        static permission = 'granted';
        constructor(title) {
          window.lastNotification = title;
        }
      },
    });
  });
  await p.goto(`${ORIGIN}/#/placement/${view.id}`);
}

async function backgroundCheck(p) {
  await p.evaluate(() => {
    Object.defineProperty(document, 'hidden', { configurable: true, value: true });
  });
  await p.clock.setFixedTime(new Date(Date.now() + 31000));
}

async function returnToPlacement(p) {
  await p.evaluate(() => {
    delete document.hidden;
    document.dispatchEvent(new Event('visibilitychange'));
  });
}

async function checkPendingActivation(browser, expect) {
  const p = await browser.newPage({ locale: 'en-US' });
  const view = fixture('view-placement');
  view.size = [1, 2, 1];
  view.contents = {};
  const plank = view.palette.findIndex((e) => e?.n === 'minecraft:oak_planks');
  const repeater = view.palette.findIndex((e) => e?.n === 'minecraft:repeater');
  view.blocks = Buffer.from([plank, 0, repeater, 0]).toString('base64');
  const fresh = Promise.withResolvers();
  let missing = false;
  await p.route('**/api/status?*', async (r) => {
    const countsOnly = new URL(r.request().url()).searchParams.has('counts');
    if (countsOnly) missing = true;
    const counts = missing ? [0, 1, 1, 0, 0, 0, 0, 0, 0] : [0, 2, 0, 0, 0, 0, 0, 0, 0];
    if (countsOnly) return r.fulfill({ json: { counts } });
    if (missing) await fresh.promise;
    return r.fulfill({ json: { counts, status: Buffer.from(missing ? [1, 2] : [1, 1]).toString('base64') } });
  });
  await watchPlacement(p, view);
  await p.waitForSelector('.ready.ok');
  await backgroundCheck(p);
  await p.waitForSelector('.big-pct strong:text-is("50.0%")');
  await returnToPlacement(p);
  expect(!(await p.locator('.ready').count()), 'activation verdict shown while waiting for block details');
  fresh.resolve();
  await p.waitForSelector('.ready:not(.ok)');
  await p.close();
}

async function checkPendingWalk(browser, expect) {
  const p = await browser.newPage({ locale: 'en-US' });
  const view = fixture('view-placement');
  view.size = [2, 1, 1];
  view.contents = {};
  view.blocks = Buffer.from([1, 0, 1, 0]).toString('base64');
  const fresh = Promise.withResolvers();
  let complete = false;
  await p.route('**/api/status?*', async (r) => {
    const counts = [0, 2, 0, 0, 0, 0, 0, 0, 0];
    if (new URL(r.request().url()).searchParams.has('counts')) {
      complete = true;
      return r.fulfill({ json: { counts } });
    }
    if (complete) await fresh.promise;
    else {
      counts[1] = 0;
      counts[3] = counts[4] = 1;
    }
    return r.fulfill({ json: { counts, status: Buffer.from(complete ? [1, 1] : [3, 4]).toString('base64') } });
  });
  await watchPlacement(p, view);
  await p.click('#walk-next');
  await p.waitForSelector('.walk-at');
  expect(!(await p.locator('.ready').count()), 'activation verdict shown for a dirt-only placement');
  await backgroundCheck(p);
  await p.waitForSelector('.big-pct strong:text-is("100%")');
  await p.waitForFunction(() => window.lastNotification === 'Build finished');
  await returnToPlacement(p);
  expect(!(await p.locator('.walk, #walk-done').count()), 'old problem shown while waiting for block details');
  await p.evaluate(() => {
    document.getElementById('announce').textContent = '';
  });
  await p.keyboard.press('n');
  await p.evaluate(() => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done))));
  expect(!(await p.textContent('#announce'))?.includes('Problem '), 'N visited an old problem after completion');
  fresh.resolve();
  await p.waitForSelector('.chip.live');
  expect(!(await p.locator('#walk-next').count()), 'fresh completion still has a next problem');
  complete = false;
  await p.waitForSelector('#walk-next');
  await p.keyboard.press('n');
  expect(await p.isVisible('.walk-at'), 'N did not recover when problems returned');
  await p.close();
}

async function checkRawEstimate(browser, expect) {
  for (const scenario of ['healthy', 'failure', 'bed']) {
    const bed = scenario === 'bed';
    const p = await browser.newPage({ locale: 'en-US' });
    const view = fixture('view-placement');
    const rateLimit = scenario === 'healthy' ? 500 : 429;
    if (scenario === 'healthy') {
      view.type = 'shared';
      view.source = 'shared';
      view.id = fixture('state').shared[0].id;
    }
    const block = (name, props) => ({ ...view.palette[1], n: `minecraft:${name}`, p: props });
    view.origin = [15, 64, 0];
    view.size = [2, 1, 1];
    view.contents = {};
    view.palette = bed
      ? [view.palette[0], block('red_bed', 'facing=east,part=foot'), block('red_bed', 'facing=east,part=head')]
      : [view.palette[0], block('oak_slab', 'type=double')];
    view.blocks = Buffer.from([1, 0, bed ? 2 : 1, 0]).toString('base64');
    view.recipes = { items: { 'minecraft:oak_slab': { r: [[6, ...Array(3).fill(['minecraft:oak_planks'])]] } } };
    let second = scenario === 'healthy' ? 2 : 5;
    let failed = false;
    let hold;
    let recovery;
    await p.route('**/api/state', (r) => r.fulfill({ json: fixture('state') }));
    await p.route('**/api/view?*', (r) => r.fulfill({ json: view }));
    await p.route('**/api/status?*', async (r) => {
      if (new URL(r.request().url()).searchParams.has('counts'))
        return r.fulfill({ json: { counts: [0, 2, 0, 0, 0, 0, 0, 0, 0] } });
      if (hold) {
        await hold.promise;
        hold = null;
        return r.fulfill({ status: rateLimit, json: { error: 'rate-limited' } });
      }
      if (recovery) await recovery.promise;
      if (failed) return r.fulfill({ status: 503, json: { error: 'Service unavailable' } });
      const counts = Array(9).fill(0);
      counts[1]++;
      counts[second]++;
      return r.fulfill({ json: { counts, status: Buffer.from([1, second]).toString('base64') } });
    });
    await p.addInitScript(() => {
      localStorage.setItem('litweb.notify', JSON.stringify({ done: true }));
      Object.defineProperty(window, 'Notification', {
        value: class {
          static permission = 'granted';
          constructor(title) {
            window.lastNotification = title;
          }
        },
      });
      Object.defineProperty(navigator, 'clipboard', { value: { writeText: async (text) => (window.copied = text) } });
    });
    await p.goto(`${ORIGIN}/#/${view.type}/${view.id}`);
    await p.waitForSelector(second === 5 ? '[data-legend="5"]' : '.big-pct strong:text-is("50.0%")');
    await p.click('[data-mat-mode="raw"]');
    const estimate = 'Unchecked blocks count as missing, even for leftovers.';
    const cached = 'Progress update failed. Showing the last known counts.';
    const ingredients = 'Oak Planks\t3\t\n\nEach craft is rounded up. Left over: 4 Oak Slab';
    const copy = async (palette = false) => {
      await p.evaluate(() => {
        window.copied = null;
      });
      if (palette) {
        await p.click('#open-palette');
        await p.fill('#palette-input', 'Copy material list');
        await p.press('#palette-input', 'Enter');
      } else await p.click('#copy-mats');
      return p.evaluate(() => window.copied);
    };
    const check = async (expected) => {
      const panel = await p.locator('section:has(#copy-mats)').textContent();
      expect(panel.includes(cached) === failed, panel);
      expect(panel.includes(estimate) === (second === 5), panel);
      expect(panel.includes('For the blocks not placed yet.') === (!failed && second !== 5), panel);
      const text = await copy();
      expect(text === expected, `Raw Copy: got "${text}", expected "${expected}"`);
    };
    const pending = async () => {
      const panel = p.locator('section:has(#materials)');
      expect((await panel.textContent()).includes('Waiting for updated material counts…'), 'missing pending message');
      expect(!(await panel.locator('.mat, #copy-mats, #json-mats').count()), 'stale ingredients still available');
      expect(!(await p.locator('.chip.live').count()), 'pending materials marked live');
      expect((await copy(true)) === null, 'command palette copied stale ingredients');
      expect(
        (await p.locator('.toast').last().textContent()).includes('Waiting for updated material counts…'),
        'missing feedback from the Copy command',
      );
      await p.click('[data-mat-mode="blocks"]');
      expect((await panel.textContent()).includes('Remaining unknown'), 'pending shortage shown as exact');
      expect((await copy()) === 'Oak Slab\tRemaining unknown\t4 total', 'stale Blocks copy');
      await p.click('[data-mat-mode="raw"]');
    };
    const refresh = async (expected) => {
      failed = scenario !== 'healthy';
      if (failed) await p.locator('#updated-at').filter({ hasText: 'Service unavailable' }).waitFor();
      await check(expected);
      if (second === 2) {
        // Finished builds can see 100% in the background before the next full check supplies block details.
        await p.evaluate(() => {
          Object.defineProperty(document, 'hidden', { configurable: true, value: true });
        });
        await p.clock.setFixedTime(new Date(Date.now() + 31000));
        await p.waitForSelector('.big-pct strong:text-is("100%")');
        await p.waitForFunction(() => window.lastNotification === 'Build finished');
        hold = Promise.withResolvers();
        const foreground = p.waitForRequest((r) => r.url().includes('/api/status?') && !r.url().includes('counts=1'));
        await p.evaluate(() => {
          delete document.hidden;
          document.dispatchEvent(new Event('visibilitychange'));
        });
        await foreground;
        if (!failed) await pending();
        const cooldown = p.waitForResponse((r) => r.url().includes('/api/status?') && r.status() === rateLimit);
        recovery = Promise.withResolvers();
        hold.resolve();
        await cooldown;
        if (failed) await check(expected);
        else {
          second = 1;
          await pending();
        }
      }
      failed = false;
      recovery?.resolve();
      await p.waitForSelector('.chip.live');
      if (second === 2) await p.waitForSelector('.big-pct strong:text-is("50.0%")');
    };
    if (scenario === 'healthy') {
      await refresh(ingredients);
      await check('');
      expect((await copy(true)) === '', 'command palette did not copy the fresh empty recipe');
      await p.click('[data-mat-mode="blocks"]');
      expect((await copy()) === 'Oak Slab\t0 left\t4/4', 'fresh shortage missing');
      await p.close();
      continue;
    }
    await check(bed ? estimate : `${estimate}\n\n${ingredients}`);
    if (bed) {
      await refresh(`${cached} ${estimate}`);
      await check(estimate);
    } else {
      second = 2;
      await p.waitForSelector('[data-legend="5"]', { state: 'detached' });
      await check(ingredients);
      await refresh(`${cached}\n\n${ingredients}`);
      await check(ingredients);
    }
    second = 1;
    await p.waitForSelector('.big-pct strong:text-is("100%")');
    await check('');
    if (!bed) {
      await refresh(cached);
      await check('');
    }
    await p.close();
  }
}

async function checkNavigation(browser, expect) {
  const p = await browser.newPage({ locale: 'en-US' });
  const state = fixture('state');
  const [placement] = state.placements;
  placement.id = 'buildprint:minecraft:overworld/My Farm@[10, 64, -20]#2';
  const hash = `#/placement/${encodeURIComponent(placement.id)}`;
  const url = `${ORIGIN}/view/?server=${encodeURIComponent(state.server.key)}`;
  const html = readFileSync(new URL('index.html', WEB), 'utf8').replace('<head>', '$&<base href="/demo/">');
  await p.route('**/view/?*', (r) => r.fulfill({ contentType: 'text/html', body: html }));
  await p.route('**/api/state', (r) => r.fulfill({ json: state }));
  let requested;
  await p.route('**/api/view?*', (r) => {
    const params = new URL(r.request().url()).searchParams;
    requested = params.get('type');
    if (requested === 'selection') return r.fulfill({ json: fixture('view-selection') });
    expect(params.get('id') === placement.id, 'placement request lost its ID');
    return r.fulfill({ json: { ...fixture('view-placement'), id: placement.id } });
  });
  await p.addInitScript(() => {
    window.litescape = { openWindow: (hash) => (window.destination = hash) };
  });
  await p.goto(url);
  const row = (type) => p.locator(`#nav [data-desc*='"${type}"']`);
  const current = async (type, route) => {
    await p.locator(`#nav [aria-current=true][data-desc*='"${type}"']`).waitFor();
    await p.locator('#overlay').waitFor({ state: 'hidden' });
    if (requested !== type) throw new Error(`expected a ${type} request, got ${requested}`);
    expect(p.url() === url + route, `${type} has the wrong URL: ${p.url()}`);
  };
  await current('selection', '#/selection');
  const start = await p.evaluate(() => history.length);
  await row('placement').click({ modifiers: ['ControlOrMeta'] });
  if ((await p.evaluate(() => window.destination)) !== hash) throw new Error('new window received the wrong route');
  await current('selection', '#/selection');
  await row('placement').click();
  await current('placement', hash);
  await row('placement').click();
  if ((await p.evaluate(() => history.length)) !== start + 1) throw new Error('one picked view should add one entry');
  await p.goBack();
  await current('selection', '#/selection');
  await p.goForward();
  await current('placement', hash);
  await p.close();
}

async function checkMaterialProgress(browser, expect) {
  const p = await browser.newPage({ locale: 'en-US' });
  const view = fixture('view-placement');
  const block = (name, props = '') => ({ ...view.palette[1], n: `minecraft:${name}`, p: props });
  // The chunk boundary splits both the dirt row and the bed. Only the foot costs an item.
  view.origin = [13, 64, 0];
  view.size = [7, 1, 1];
  view.palette = [
    view.palette[0],
    block('oak_planks'),
    block('dirt'),
    block('red_bed', 'facing=east,part=foot'),
    block('red_bed', 'facing=east,part=head'),
    block('oak_slab', 'type=double'),
    block('stone_slab', 'type=double'),
  ];
  view.blocks = Buffer.from([1, 2, 3, 4, 5, 6, 2].flatMap((id) => [id, 0])).toString('base64');
  let loaded = false;
  await p.route('**/api/state', (r) => r.fulfill({ json: { ...fixture('state'), inv: {} } }));
  await p.route('**/api/view?*', (r) => r.fulfill({ json: view }));
  await p.route('**/api/status?*', (r) => {
    const cells = loaded ? [2, 1, 1, 1, 1, 2, 2] : [2, 1, 1, 5, 5, 5, 5];
    const counts = Array(9).fill(0);
    for (const status of cells) counts[status]++;
    return r.fulfill({ json: { counts, status: Buffer.from(cells).toString('base64') } });
  });
  await p.addInitScript(() => {
    Object.defineProperty(navigator, 'clipboard', { value: { writeText: async (text) => (window.copied = text) } });
  });
  await p.goto(`${ORIGIN}/#/placement/${view.id}`);
  await p.waitForSelector('[data-legend="5"]');
  const copy = async () => {
    await p.click('#copy-mats');
    return p.evaluate(() => window.copied.split('\n'));
  };
  const before = await copy();
  await p.check('#mat-hide');
  for (const name of ['Oak Slab', 'Stone Slab', 'Dirt', 'Red Bed']) {
    const total = name === 'Red Bed' ? 1 : 2;
    expect(before.includes(`${name}\tRemaining unknown\t${total} total`), before.join('\n'));
    const row = p.locator('.mat[data-mat]').filter({ hasText: name });
    const text = await row.textContent();
    expect(text.includes('Remaining unknown') && text.includes(`${total} total`) && !text.includes('need'), text);
    expect(!(await row.locator('.m-done, .mini-bar').count()), name);
  }
  expect(before.includes('Oak Planks\t1 left\t0/1'), 'verified row lost its count');
  loaded = true;
  await p.waitForSelector('[data-legend="5"]', { state: 'detached' });
  const after = await copy();
  expect(after.includes('Oak Slab\t0 left\t2/2'), 'built double slab still needed');
  expect(after.includes('Stone Slab\t2 left\t0/2'), 'empty double slab lost its cost');
  expect(after.includes('Dirt\t1 left\t1/2') && after.includes('Red Bed\t0 left\t1/1'), after.join('\n'));
  await p.close();
}

async function checkSharedStock(browser, expect) {
  for (const wallFirst of [true, false]) {
    const p = await browser.newPage({ locale: 'en-US' });
    const view = fixture('view-placement');
    const wall = view.palette.find((e) => e?.n === 'minecraft:wall_torch');
    const torch = { ...wall, n: wall.i, p: '' };
    // Same two positions across a chunk boundary, with only the palette order reversed.
    view.origin = [15, 64, 0];
    view.size = [2, 1, 1];
    view.contents = {};
    view.palette = [view.palette[0], ...(wallFirst ? [wall, torch] : [torch, wall])];
    view.blocks = Buffer.from(wallFirst ? [2, 0, 1, 0] : [1, 0, 2, 0]).toString('base64');
    const state = { ...fixture('state'), inv: { [wall.i]: 1 } };
    let loaded = false;
    await p.route('**/api/state', (r) => r.fulfill({ json: state }));
    await p.route('**/api/view?*', (r) => r.fulfill({ json: view }));
    await p.route('**/api/status?*', (r) => {
      const counts = Array(9).fill(0);
      const cells = [2, loaded ? 2 : 5];
      for (const status of cells) counts[status]++;
      return r.fulfill({ json: { counts, status: Buffer.from(cells).toString('base64') } });
    });
    await p.goto(`${ORIGIN}/#/placement/${view.id}`);
    const unknown = p.locator('[data-legend="5"]');
    await unknown.waitFor();
    const row = (id) => p.locator(`[data-tick="block|${id}"] + .mat`);
    const standing = await row(torch.n).textContent();
    expect(standing.includes('have 1, need 0') && standing.includes('1 left'), standing);
    await p.check('#mat-hide');
    const ticks = p.locator('.mat-row [data-tick]');
    const only = async (id) => (await ticks.count()) === 1 && (await row(id).count()) === 1;
    expect(await only(wall.n), 'the unchecked wall torch spent the only torch');
    loaded = true;
    await unknown.waitFor({ state: 'detached' });
    const uncovered = wallFirst ? torch.n : wall.n;
    expect(await only(uncovered), 'two verified gaps must spend one torch in palette order');
    loaded = false;
    await unknown.waitFor();
    expect(await only(wall.n), 'the unchecked wall torch kept its credit');
    await p.close();
  }
}

async function checkSharedViewLink(browser, expect) {
  const p = await browser.newPage({ locale: 'en-US' });
  const state = fixture('state');
  const [share] = state.shared;
  share.access = 'everyone';
  await p.route('**/api/state', (r) => r.fulfill({ json: state }));
  await p.route('**/api/view?*', (r) => r.fulfill({ json: fixture('view-shared') }));
  await p.route('**/api/status?*', (r) => r.fulfill({ json: fixture('status-shared') }));
  await p.addInitScript(() => {
    Object.defineProperty(navigator, 'clipboard', { value: { writeText: async (text) => (window.copied = text) } });
  });
  await p.goto(`${ORIGIN}/#/shared/${share.id}`);
  await p.click('[data-cam=on]');
  await p.click('[data-mode=single]');
  await p.press('#layer-slider', 'ArrowLeft');
  const layer = await p.inputValue('#layer-slider');
  await p.click('#act-views');
  await p.fill('#view-name', 'PrivateName');
  await p.click('#view-save');
  await p.waitForSelector('#view-list [aria-label=PrivateName]');
  await p.keyboard.press('Escape');
  await p.click('[data-cam=""]');
  await p.press('#layer-slider', 'ArrowLeft');
  expect((await p.inputValue('#layer-slider')) !== layer, 'the live layer did not change');
  await p.click('[data-mode=all]');
  await p.click('#act-views');
  await p.getByRole('button', { name: 'Copy view link without the name' }).click();
  const link = await p.evaluate(() => window.copied);
  if (!link?.startsWith(`${ORIGIN}/?server=#/shared/${share.id}/view1/`)) throw new Error('wrong shared view URL');
  expect(!decodeURIComponent(link).includes('PrivateName'), 'the copied link includes the local name');
  await p.goto(link);
  await p.waitForSelector('[data-cam=on][aria-checked=true]');
  expect(await p.isVisible('[data-mode=single][aria-checked=true]'), 'the link lost the saved layer mode');
  expect((await p.inputValue('#layer-slider')) === layer, 'the link opened a different layer');
  await p.close();
}

async function checkSharedSwap(browser, expect) {
  const p = await browser.newPage({ locale: 'en-US' });
  const state = fixture('state');
  const view = fixture('view-shared');
  const status = fixture('status-shared');
  const oak = 'minecraft:oak_planks';
  const spruce = 'minecraft:spruce_planks';
  const block = { ...view.palette.find((e) => e.n === oak), n: spruce };
  await p.route('**/api/state', (r) => r.fulfill({ json: state }));
  await p.route('**/api/view?*', (r) => r.fulfill({ json: view }));
  await p.route('**/api/blocks', (r) => r.fulfill({ json: { blocks: [[spruce, '', '']] } }));
  await p.route('**/api/block?*', (r) => r.fulfill({ json: { states: [block], tex: view.tex } }));
  let swaps = 0;
  await p.route('**/api/status?*', (r) => {
    const pairs = new URL(r.request().url()).searchParams.get('swaps');
    if (!pairs) return r.fulfill({ json: status });
    expect(pairs === JSON.stringify([[oak, spruce]]), 'shared check lost the replacement');
    if (++swaps === 1) return r.fulfill({ status: 500, json: { error: 'rate-limited' } });
    return r.fulfill({ json: { ...status, swapped: true } });
  });
  await p.clock.install({ time: new Date(0) });
  await p.goto(`${ORIGIN}/#/shared/${state.shared[0].id}`);
  await p.waitForSelector('#updated-at');
  await p.locator(`[data-swap="${oak}"]`).dispatchEvent('click');
  await p.waitForSelector('#palette-list .pal-item');
  await p.clock.pauseAt(new Date(60000));
  await p.keyboard.press('Enter');
  await p.getByText('Retrying…', { exact: true }).waitFor();
  await p.clock.fastForward(749);
  expect(swaps === 1, 'retried while the server still limits shared checks');
  await p.clock.fastForward(1);
  await p.waitForSelector('#updated-at');
  expect(swaps === 2, 'expected one retry for the changed palette');
  await p.close();
}

async function checkSurroundings(browser, expect) {
  const p = await browser.newPage({ locale: 'en-US', viewport: { width: 1280, height: 900 } });
  const state = fixture('state');
  const [placement] = state.placements;
  delete placement.sharedId;
  state.shared = [];
  const bare = fixture('view-placement');
  const preview = {
    ...fixture('view-shared'),
    type: 'placement',
    id: placement.id,
    previewRadius: 8,
    loaded: 8,
    chunks: 9,
  };
  const status = fixture('status-placement');
  const writes = [];
  p.on('request', (r) => {
    if (r.method() !== 'GET') writes.push(r.url());
  });
  await p.route('**/api/state', (r) => r.fulfill({ json: state }));
  await p.route('**/api/status?*', (r) => r.fulfill({ json: status }));
  await p.route('**/api/view?*', (r) =>
    r.fulfill({ json: new URL(r.request().url()).searchParams.get('margin') === '8' ? preview : bare }),
  );
  await p.goto(`${ORIGIN}/#/placement/${placement.id}`);
  await p.click('[data-mode=single]');
  await p.locator('#layer-slider').evaluate((slider) => {
    slider.value = '1';
    slider.dispatchEvent(new Event('input', { bubbles: true }));
  });
  await p.click('[data-filter=problems]');
  await p.locator('[data-mat]').first().click();
  await p.click('[data-radius="8"]');
  await p.waitForSelector('[data-radius="8"][aria-checked=true]');
  await p.waitForFunction(() => document.getElementById('overlay').hidden);
  expect(await p.isVisible('[data-mode=single][aria-checked=true]'), 'preview left single layer mode');
  expect((await p.textContent('#layer-value')) === 'y -62', 'preview changed the selected world layer');
  expect(await p.isVisible('[data-filter=all][aria-checked=true]'), 'progress filter hid the preview');
  expect(!(await p.isVisible('[data-mat][aria-pressed=true]')), 'isolated material hid the preview');
  expect(await p.isVisible('[data-margin="16"][aria-checked=true]'), 'preview changed the share radius');
  expect(await p.getByText('Loaded chunks · 8/9').isVisible(), 'missing preview coverage');
  await p.click('[data-margin="32"]');
  expect(await p.isVisible('[data-radius="8"][aria-checked=true]'), 'share radius changed the preview');
  await p.click('[data-radius="0"]');
  await p.waitForSelector('[data-radius="0"][aria-checked=true]');
  expect(await p.isVisible('[data-margin="32"][aria-checked=true]'), 'clearing preview changed the share radius');
  expect((await p.textContent('#layer-value')) === 'y -62', 'clearing preview changed the selected world layer');
  expect(!writes.length, `preview wrote to the game: ${writes}`);
  await p.close();
}

// Locate the fixture's pink planks as a fraction of the frame, independent of pixel density.
function pinkPlanks(page, png) {
  return page.evaluate(async (data) => {
    const img = new Image();
    img.src = `data:image/png;base64,${data}`;
    await img.decode();
    const c = document.createElement('canvas');
    c.width = img.width;
    c.height = img.height;
    const g = c.getContext('2d');
    g.drawImage(img, 0, 0);
    const pixels = g.getImageData(0, 0, c.width, c.height).data;
    let x = 0,
      y = 0,
      n = 0;
    for (let i = 0; i < pixels.length; i += 4) {
      if (pixels[i] <= 90 || pixels[i + 1] >= 60 || pixels[i + 2] <= 60) continue;
      x += (i / 4) % c.width;
      y += Math.floor(i / 4 / c.width);
      n++;
    }
    return { fraction: n / (c.width * c.height), center: [x / n / c.width, y / n / c.height] };
  }, png.toString('base64'));
}

async function checkShaderPacks(browser, expect) {
  const p = await browser.newPage({ locale: 'en-US' });
  const state = JSON.parse(readFileSync(new URL('../website/fixtures/state.json', import.meta.url)));
  await p.route('**/api/state', (r) => r.fulfill({ json: state }));
  const packs = [];
  let fail = false;
  let requests = 0;
  let featured = 0;
  let loads = 0;
  await p.route('**/api/shaders', (r) => {
    requests++;
    if (fail) return r.fulfill({ status: 503, json: {} });
    return r.fulfill({ json: { packs, settings: { enabled: false, rain: 0 } } });
  });
  await p.route('**/api/shaders/featured', (r) => {
    featured++;
    return r.fulfill({ json: { featured: [], offline: true } });
  });
  await p.route('**/api/shaders/settings', (r) => r.fulfill({ json: {} }));
  await p.route('**/api/shaders/load', (r) => {
    loads++;
    return r.fulfill({ json: { programs: {}, options: [] } });
  });
  await p.goto(`${ORIGIN}/#/selection`);
  await p.click('#tab-shaders');
  await p.getByText('No packs yet.', { exact: false }).waitFor();
  packs.push({ id: 'local.zip', name: 'Local' });
  await p.click('#tab-details');
  await p.click('#tab-shaders');
  await p.click('[data-pack="local.zip"]');
  await p.waitForSelector('#gl-iris:not([hidden])');
  await p.click('[data-rain="1"]');
  packs.push({ id: 'second.zip', name: 'Second' });
  fail = true;
  const before = requests;
  await p.evaluate(() => {
    window.dispatchEvent(new Event('focus'));
    window.dispatchEvent(new Event('focus'));
  });
  const retry = p.locator('.toast.error .t-action');
  await retry.waitFor();
  const selected = p.locator('[data-pack="local.zip"][aria-checked=true]');
  expect(await selected.isVisible(), 'a failed refresh lost the selected pack');
  fail = false;
  await retry.click();
  await p.waitForSelector('[data-pack="second.zip"]');
  expect(requests === before + 2, 'expected one scan on focus and one on Retry');
  await p.click('#toggle-inspector');
  packs.push({ id: 'third.zip', name: 'Third' });
  await p.evaluate(() => window.dispatchEvent(new Event('focus')));
  await p.click('#toggle-inspector');
  await p.waitForSelector('[data-pack="third.zip"]');
  expect(requests === before + 3, 'expected one scan when reopening the inspector');
  expect(await selected.isVisible(), 'refresh lost the selected pack');
  expect(await p.isVisible('[data-rain="1"][aria-checked=true]'), 'refresh restored saved weather');
  expect(await p.isVisible('#gl-iris'), 'refresh disabled the active shader');
  expect(loads === 1 && featured === 1, 'refresh recompiled a pack or fetched featured packs again');
  await p.close();
}

// A pack with no sky pass relies on the clear colour even on the first frame at a new size.
async function checkShaderShot(browser, expect) {
  const p = await browser.newPage();
  const pack = 'terrain.zip';
  await p.route('**/api/shaders', (route) =>
    route.fulfill({ json: { packs: [{ id: pack }], settings: { pack, enabled: true, scale: 0.5 } } }),
  );
  // Multiply the cyan background by a sampler-only buffer's default white, then swap red and blue.
  const final = {
    vs: `#version 300 es
in vec4 iris_Vertex;
void main() { gl_Position = vec4(iris_Vertex.xy * 2.0 - 1.0, 0.0, 1.0); }`,
    fs: `#version 300 es
precision highp float;
uniform sampler2D colortex0, colortex1;
out vec4 color;
void main() {
  ivec2 p = ivec2(gl_FragCoord.xy);
  color = texelFetch(colortex0, p, 0).bgra * texelFetch(colortex1, p, 0);
}`,
  };
  await p.route('**/api/shaders/load', (route) =>
    route.fulfill({ json: { programs: { final }, options: [], buffers: { clearColor: { colortex0: '0,1,1,1' } } } }),
  );
  await p.goto(ORIGIN);
  await p.waitForSelector('#gl-iris[width]:not([hidden])');
  const viewport = () => p.locator('#gl-iris').evaluate((c) => [c.width, c.height, c.hidden].join());
  const original = await viewport();
  await p.click('#act-shot');
  await p.locator('#gl-iris').evaluate((c) => c.getContext('webgl2').enable(0)); // stale INVALID_ENUM
  const [shot] = await Promise.all([p.waitForEvent('download'), p.click('#shot-save')]);
  const png = readFileSync(await shot.path());
  expect(png.readUInt32BE(16) === 1920 && png.readUInt32BE(20) === 1080, 'shader export used the live scale');
  const corner = await p.evaluate(async (data) => {
    const img = new Image();
    img.src = `data:image/png;base64,${data}`;
    await img.decode();
    const g = document.createElement('canvas').getContext('2d');
    g.drawImage(img, 0, 0);
    return g.getImageData(0, 0, 1, 1).data.join();
  }, png.toString('base64'));
  expect(corner === '255,255,0,255', `shader screenshot lost its background: ${corner}`);
  expect((await viewport()) === original, 'save changed the shader viewport');
  await p.close();
}

async function check(name, browserType, executablePath) {
  const browser = await browserType.launch({
    executablePath,
    headless: !(name === 'firefox' && process.platform === 'linux' && process.env.CI && process.env.DISPLAY),
    firefoxUserPrefs: { 'webgl.force-enabled': true },
  });
  const problems = [];
  const expect = (ok, problem) => ok || problems.push(problem);
  try {
    if (name === 'chromium') {
      await checkChineseDemo(browser, expect);
      await checkDownloads(browser, expect);
      await checkFailedSwitch(browser, expect);
      await checkDenseReload(browser, expect);
      await checkPinDestination(browser, expect);
      await checkSharedPlacement(browser, expect);
      await checkDesignerNotes(browser, expect);
      await checkPinSave(browser, expect);
      await checkCanceledExport(browser, expect);
      await checkReopenedExport(browser, expect);
    }
    if (name === 'chromium') await checkSharedSwap(browser, expect);
    await checkPendingActivation(browser, expect);
    await checkPendingWalk(browser, expect);
    await checkRawEstimate(browser, expect);
    await checkSurroundings(browser, expect);
    if (name === 'chromium') {
      await checkShaderPacks(browser, expect);
      await checkShaderShot(browser, expect);
    }
    await checkNavigation(browser, expect);
    await checkMaterialProgress(browser, expect);
    await checkSharedStock(browser, expect);
    await checkSharedViewLink(browser, expect);
    await checkFileLanguage(browser, expect);
    await checkHeldDraft(browser, expect);
    const ctx = await browser.newContext({ locale: 'en-US', viewport: { width: 1280, height: 800 } });
    const p = await ctx.newPage();
    p.setDefaultTimeout(20000);
    const sent = [];
    p.on('pageerror', (e) => problems.push(e.message));
    p.on('websocket', (w) => sent.push(`a socket to ${w.url()}`));
    ctx.on('request', (r) => {
      const blob = r.url().startsWith(`blob:${ORIGIN}/`);
      const ours = r.url().startsWith(`${ORIGIN}/`) && r.method() === 'GET' && !r.postData() && r.url().length < 200;
      if (!blob && !ours) sent.push(`${r.method()} ${r.url().slice(0, 200)}`);
    });
    const loaded = async () => {
      await p.waitForSelector('#look-note:not([hidden])');
      await p.waitForFunction(() => document.getElementById('overlay').hidden);
      await p.waitForTimeout(500);
    };
    const note = () => p.textContent('#look-note');
    // WebKit reports a fetch started during unload as an access-control error.
    // Leave just after a real state poll finishes, before the next one is due.
    const finishPoll = async () => {
      const response = await p.waitForResponse(`${ORIGIN}/api/state`);
      if (!response.ok()) throw new Error(`GET /api/state returned ${response.status()}`);
      expect((await response.json()).look === 'open', 'state poll lost the open look');
    };
    const pink = async (page = p) => (await pinkPlanks(page, await page.locator('#gl').screenshot())).fraction;

    const cottage = Array.from(
      readFileSync(new URL('../src/gametest/resources/litescape/cottage.litematic', import.meta.url)),
    );
    const openFile = async (page) => {
      await page.goto(`${ORIGIN}/files.html`);
      await page.waitForSelector('[data-open-file]', { state: 'attached' });
      await page.evaluate((bytes) => {
        const file = new File([new Uint8Array(bytes)], 'Cottage.litematic', { lastModified: 123 });
        const legacy = `file:${file.name}:${file.size}:${file.lastModified}`;
        const notes = JSON.parse(localStorage.getItem('litweb.pins') || '{}');
        notes[legacy] = [{ at: [1, 2, 3], text: 'Local note' }];
        localStorage.setItem('litweb.pins', JSON.stringify(notes));
        const dataTransfer = new DataTransfer();
        dataTransfer.items.add(file);
        window.dispatchEvent(new DragEvent('drop', { dataTransfer }));
      }, cottage);
      await page.waitForSelector('[data-move-notes]');
    };
    await openFile(p);
    await p.locator('#overlay').waitFor({ state: 'hidden' });
    const { x, y } = await checkCottage(p);
    await p.click('#act-views');
    await p.fill('#view-name', 'Untouched');
    await p.click('#view-save');
    await p.waitForSelector('#view-list [aria-label=Untouched]');
    await p.keyboard.press('Escape');
    await p.click('[data-mode=single]');
    expect((await p.textContent('#layer-value')) === 'y 12', 'Layer opened above the cottage roof');
    await p.locator('#layer-slider').press('ArrowUp');
    expect(
      (await p.textContent('#layer-value')) === 'y 13',
      'the slider could not reach the empty slice above the roof',
    );
    await p.click('[data-mode=all]');
    await p.click('[data-mode=single]');
    expect((await p.textContent('#layer-value')) === 'y 13', 'Layer discarded a deliberately empty slice');
    await p.click('[data-mode=order]');
    await p.keyboard.press('PageDown');
    await p.click('[data-mode=single]');
    expect((await p.textContent('#layer-value')) === 'y 13', 'Order changed a hidden layer height');
    await p.click('#act-views');
    await p.click('#view-list [aria-label=Untouched]');
    await p.click('[data-mode=single]');
    expect((await p.textContent('#layer-value')) === 'y 12', 'restoring All treated the default height as chosen');
    await p.click('[data-mode=all]');
    await checkCottage(p);
    await p.click('[data-move-notes]');
    await p.waitForSelector('#pins .pin-text');
    expect((await p.textContent('#pins .pin-text')) === 'Local note', 'the file viewer lost a moved note');

    const cursor = () => p.locator('#gl').evaluate((canvas) => getComputedStyle(canvas).cursor);
    await p.click('[data-pin-add]');
    expect((await cursor()) === 'crosshair', 'picking a note has no crosshair');
    await p.click('[data-pin-cancel]');
    expect((await cursor()) !== 'crosshair', 'canceling note placement kept the crosshair');
    await p.click('[data-pin-edit="0"]');
    await p.click('#act-measure');
    await p.click('[data-pin-cancel]');
    expect((await cursor()) === 'crosshair', 'canceling a note draft cleared the Measure crosshair');
    await p.mouse.click(x, y);
    expect((await p.locator('.measure-end').count()) === 1, 'Measure lost the next block after canceling a note');
    await p.keyboard.press('Escape');
    expect((await cursor()) !== 'crosshair', 'leaving Measure kept the crosshair');

    const mover = await ctx.newPage();
    const warning = p.getByText('Local notes and ticks may be lost on reload.', { exact: true });
    const stored = () => mover.evaluate(() => localStorage.getItem('litweb.pins'));
    for (const scenario of ['unchanged', 'disputed', 'identified']) {
      await openFile(p);
      await openFile(mover);
      // Firefox throttles the background tab's frames while Playwright checks button stability.
      await p.bringToFront();
      await p.click('[data-pin-edit="0"]');
      if (scenario !== 'unchanged') await p.fill('#pin-text', 'Edited');
      await mover.bringToFront();
      await mover.click('[data-move-notes]');
      if (scenario === 'unchanged') {
        // Simulate an older tab rewriting the list without IDs. The next
        // draft starts on an unidentified row that the mover will upgrade.
        await mover.evaluate(() => {
          const notes = JSON.parse(localStorage.getItem('litweb.pins'));
          for (const rows of Object.values(notes)) for (const row of rows) delete row.localId;
          localStorage.setItem('litweb.pins', JSON.stringify(notes));
        });
      }
      const expected = JSON.parse(await stored());
      if (scenario === 'identified') {
        const [rows] = Object.values(expected);
        expect(!!rows[0].localId, 'a moved note has no local ID');
        rows[0].text = 'Edited';
      }
      await p.bringToFront();
      await p.click('[data-pin-save]');
      expect((await stored()) === JSON.stringify(expected), `wrong note saved for a ${scenario} draft`);
      expect((await warning.count()) === Number(scenario === 'disputed'), 'unexpected warning count for a draft');
      if (scenario === 'disputed') {
        expect((await p.inputValue('#pin-text')) === 'Edited', 'the disputed draft was lost');
        await p.click('[data-pin-cancel]');
        expect(!(await warning.count()), 'cancelling the disputed draft left a warning');
      } else expect(!(await p.isVisible('#pin-text')), 'a resolved draft stayed open');
    }
    await mover.close();
    await p.goto(`${ORIGIN}/named.html`);
    await loaded();
    expect(
      (await note()) === 'Textures from Minecraft 26.3Use my Minecraft textures',
      `a page that names its textures says ${await note()}`,
    );
    await p.route('**/api/names?*', (r) => r.fulfill({ json: { 'minecraft:oak_planks': 'Oak Planks' } }));
    await p.click('#act-export');
    await p.waitForSelector('#export-save:enabled');
    const list = await p.textContent('.export-list');
    await p.unroute('**/api/names?*');
    expect(list.includes('Block and item names where available. Some may appear in English or as IDs.'), list);
    expect(list.includes('The blocks and materials of Cottage') && !list.includes('containers'), list);
    const [namedPage] = await Promise.all([p.waitForEvent('download'), p.click('#export-save')]);
    const file = join(tmpdir(), `litescape-export-${process.pid}.html`);
    await namedPage.saveAs(file);
    const offline = await browser.newPage({ locale: 'en-US' });
    await offline.route(/^https?:/, (route) => route.abort()); // WebKit's offline mode also blocks file://
    await offline.goto(pathToFileURL(file).href);
    await offline.waitForSelector('#look-note:not([hidden])');
    expect(
      (await offline.evaluate(() => window.litescapeExport.names.ja['minecraft:oak_planks'])) === 'Oak Planks',
      'the saved Japanese table lost its English fallback',
    );
    const label = 'Textures saved with the build';
    expect((await offline.textContent('#look-note')).includes(label), 'wrong texture credit on the saved view');
    expect((await offline.textContent('#set-look-now')) === label, 'wrong texture credit in Settings');
    await offline.close();
    rmSync(file);
    await finishPoll();
    await p.goto(`${ORIGIN}/`);
    await loaded();
    expect((await note()).startsWith("Litescape's own look"), `the open look says ${await note()}`);
    expect((await pink()) < 0.001, 'the view is pink before a file is picked');
    expect(!(await p.isVisible('#act-shaders')), 'the shaders button shows without a game');

    await p.click('#look-note button');
    await p.focus('#look-pick');
    const focused = () => p.evaluate(() => document.activeElement.id);
    await p.setInputFiles('#look-file', { name: 'cat.jpg', mimeType: 'image/jpeg', buffer: Buffer.from('meow') });
    await p.waitForSelector('.look-error');
    expect((await focused()) === 'look-pick', `after a refused file the focus is on "${await focused()}"`);
    expect(/cat\.jpg isn't/.test(await p.textContent('.look-error')), "a picture isn't refused");
    await p.setInputFiles('#look-file', { ...JAR, name: 'fabric.jar', buffer: zip({ 'a.json': Buffer.from('{}') }) });
    await p.waitForFunction(() => /fabric\.jar has no/.test(document.querySelector('.look-error')?.textContent));
    // The planks can still look pink if the viewer shrinks the pack back to the saved resolution.
    await p.evaluate(() => {
      const post = Worker.prototype.postMessage;
      Worker.prototype.postMessage = function (message, ...args) {
        if (message?.type === 'load' && message.rects) {
          Worker.prototype.postMessage = post;
          window.atlasRects = [...message.rects];
        }
        return post.call(this, message, ...args);
      };
    });
    await p.setInputFiles('#look-file', JAR);
    await p.waitForSelector('.toast:has-text("Showing the textures in 26.3.jar")');
    await loaded();
    expect(/Textures from 26\.3\.jar/.test(await note()), `with a file the page says ${await note()}`);
    const toast = await p.textContent('.toast:has-text("Showing")');
    expect(/It has 2 of this build's \d+ textures/.test(toast), `the toast says ${toast}`);
    expect((await pink()) > 0.01, "the file's texture doesn't show");
    const rects = await p.evaluate(() => window.atlasRects ?? []);
    const slotWidth = (id) => {
      const i = view.tex.findIndex((t) => t.id === `minecraft:block/${id}`) * 4;
      return rects[i + 2] - rects[i];
    };
    const oak = slotWidth('oak_planks');
    expect(oak > 0 && oak === 2 * slotWidth('spruce_planks'), 'the 32px oak planks lost their double-width slot');

    // A page exported and a picture taken now hold the file's textures, and stay here too.
    await p.click('#act-export');
    await p.waitForSelector('#export-save:not([disabled])');
    expect(!(await p.locator('#export-dialog a[href*="/links"]').count()), 'the export dialog links to the survey');
    expect(
      /from the resource pack you're viewing with/.test(await p.textContent('#export-body')),
      "the export doesn't say it holds game textures",
    );
    const [saved] = await Promise.all([p.waitForEvent('download'), p.click('#export-save')]);
    const other = await browser.newPage({ locale: 'en-US', viewport: { width: 1280, height: 800 } });
    await saved.saveAs(file);
    await other.goto(pathToFileURL(file).href);
    await other.waitForFunction(() => document.getElementById('overlay')?.hidden);
    await other.waitForTimeout(500);
    expect((await pink(other)) > 0.01, "an exported page doesn't show the whole of the file's texture");
    expect(!(await other.isVisible('#look-note')), "an exported page calls the file's textures Litescape's");
    await other.close();
    rmSync(file);
    if (await p.isVisible('#export-save')) await p.keyboard.press('Escape');
    const viewport = () => p.locator('#gl').evaluate((c) => [c.width, c.height].join('x'));
    const original = await viewport();
    await p.click('#act-shot');
    const frame = p.locator('#shot-frame');
    const controls = p.locator('#shot-controls');
    const wide = await frame.boundingBox();
    expect(Math.abs(wide.width / wide.height - 16 / 9) < 0.01, 'wrong landscape preview');
    expect((await p.locator('#layers').isHidden()) && !(await p.locator('dialog[open]').count()), 'obstructed preview');
    await p.selectOption('#shot-size', '2560');
    expect((await p.textContent('#shot-pixels')) === '2560 × 1440', '2K does not show QHD dimensions');
    await p.keyboard.press('Escape');
    // WebKit can hide the controls before their select releases keyboard focus.
    await p.waitForFunction(() => {
      const bar = document.getElementById('shot-controls');
      return bar.hidden && !bar.contains(document.activeElement);
    });
    expect((await viewport()) === original && (await frame.isHidden()), 'Escape left the preview active');
    await p.keyboard.press('s');
    await p.selectOption('#shot-ratio', 'tall');
    const tall = await frame.boundingBox();
    expect(Math.abs(tall.width / tall.height - 9 / 16) < 0.01, 'wrong portrait preview');
    const preview = await pinkPlanks(p, await frame.screenshot());
    const [shot] = await Promise.all([p.waitForEvent('download'), p.click('#shot-save')]);
    const image = readFileSync(await shot.path());
    expect(image.readUInt32BE(16) === 1440 && image.readUInt32BE(20) === 2560, 'wrong portrait PNG dimensions');
    const savedPosition = await pinkPlanks(p, image);
    expect(
      preview.center.every((v, i) => Math.abs(v - savedPosition.center[i]) < 0.02),
      'PNG shifted the framed planks',
    );
    expect((await viewport()) === original && (await frame.isHidden()), 'save left the preview active');
    await p.click('#act-shot');
    await p.selectOption('#shot-ratio', 'square');
    await p.setViewportSize({ width: 360, height: 720 });
    await p.waitForFunction(() => document.getElementById('shot-frame').clientWidth === 360);
    const square = await frame.boundingBox();
    const bar = await controls.boundingBox();
    expect(square.height === square.width && bar.y + bar.height <= square.y, 'narrow controls cover the square');
    await p.selectOption('#shot-ratio', 'current');
    await p.waitForFunction(() => {
      const view = document.getElementById('stage');
      const crop = document.getElementById('shot-frame');
      return Math.abs(view.clientHeight - crop.clientHeight) <= 1 && Math.abs(view.clientWidth - crop.clientWidth) <= 1;
    });
    await p.click('#shot-cancel');
    expect((await frame.isHidden()) && (await controls.isHidden()), 'Cancel left the preview active');
    await p.setViewportSize({ width: 1280, height: 800 });
    await p.waitForFunction((size) => {
      const c = document.getElementById('gl');
      return [c.width, c.height].join('x') === size;
    }, original);
    await p.click('#act-shot');
    await p.selectOption('#shot-size', '1920');
    await p.locator('#gl').evaluate((c) => {
      c.toBlob = (done) => {
        delete c.toBlob;
        done(null);
      };
    });
    await p.click('#shot-save');
    await p.locator('.toast').filter({ hasText: "Couldn't save screenshot" }).getByText('Try again').waitFor();
    expect((await viewport()) === original && (await frame.isHidden()), 'failed encoding left the preview active');

    const unkept = await p.evaluate(() => !localStorage.getItem('litweb.textures'));
    await finishPoll();
    await p.reload();
    await loaded();
    if (unkept) {
      // WebKit's test contexts are private windows, which store no files.
      expect(name === 'webkit', "the browser couldn't keep the file");
      expect((await note()).startsWith("Litescape's own look"), `after a reload without the file: ${await note()}`);
      await p.click('#look-note button');
      await p.setInputFiles('#look-file', JAR);
      await p.waitForSelector('.toast:has-text("Showing")');
    } else expect((await pink()) > 0.01, "after a reload the file's texture doesn't show");
    await p.click('#look-note button');
    await p.click('#look-on');
    await p.click('#look-dialog [type=submit]');
    await loaded();
    expect((await pink()) < 0.001, 'switching back to the open look leaves the file showing');
    await p.click('#look-note button');
    await p.click('#look-on');
    await p.click('#look-forget');
    await p.waitForSelector('.look-drop');
    if (name !== 'webkit') expect((await focused()) === 'look-pick', `after forgetting: focus on "${await focused()}"`); // a click doesn't focus a button there
    await finishPoll();
    await p.reload();
    await loaded();
    expect((await note()).startsWith("Litescape's own look"), `after forgetting the file: ${await note()}`);
    await p.click('#look-note button');
    await p.waitForSelector('#look-dialog[open]');
    expect(await p.isVisible('.look-drop'), 'the file is still there after forgetting it');
    await p.click('#look-dialog [type=submit]');

    // Dropped on the page, with the dialog closed
    const buffer = JAR.buffer.toString('base64');
    await p.evaluate((b64) => {
      const dataTransfer = new DataTransfer();
      dataTransfer.items.add(new File([Uint8Array.from(atob(b64), (c) => c.charCodeAt(0))], 'dropped.zip'));
      document.body.dispatchEvent(new DragEvent('drop', { bubbles: true, cancelable: true, dataTransfer }));
    }, buffer);
    await p.waitForSelector('.toast:has-text("dropped.zip")');
    await finishPoll();
    await ctx.close();

    const phone = await browser.newContext({
      locale: 'en-US',
      viewport: { width: 390, height: 844 },
      hasTouch: true,
      ...(name !== 'firefox' && { isMobile: true }),
    });
    const q = await phone.newPage();
    await q.goto(`${ORIGIN}/`);
    await q.waitForSelector('#look-note:not([hidden])');
    if (await q.evaluate(() => matchMedia('(pointer: coarse) and (hover: none)').matches)) {
      expect((await q.textContent('#look-note')) === "Litescape's own look", 'a phone is offered a file to pick');
      await q.click('#look-note button');
      await q.waitForSelector('#look-dialog[open]');
      expect(!(await q.isVisible('#look-pick')), 'a phone has a button that picks a file');
      expect((await q.textContent('#look-title')) === "Litescape's own look", "a phone's dialog offers a file to pick");
      await q.click('#look-dialog [type=submit]');
      const change = await q.evaluate(() => getComputedStyle(document.getElementById('set-look')).display);
      expect(change === 'none', 'a phone can change its textures in Settings');
      await q.goto(`${ORIGIN}/named.html`);
      await q.waitForSelector('#look-note:not([hidden])');
      const named = await q.textContent('#look-note');
      expect(named === 'Textures from Minecraft 26.3', `a phone on a page that names its textures sees ${named}`);
    } else expect(name === 'firefox', "the phone's page doesn't know it's on a phone"); // Firefox can't pretend to be one

    expect(!sent.length, `sent: ${sent.join(', ')}`);
    expect(!received, `the server got ${received} requests with data`);
  } finally {
    await browser.close();
  }
  return problems;
}

const pw = await import('playwright-core');
let ran = 0;
for (const name of wanted.length ? wanted : ['chromium', 'firefox', 'webkit']) {
  let problems;
  try {
    problems = await check(name, pw[name], process.env[name.toUpperCase()]);
  } catch (e) {
    if (/Executable doesn't exist|Failed to launch/.test(e.message) && !wanted.length) {
      console.log(`- ${name}: not installed, skipped`);
      continue;
    }
    problems = [e.message];
  }
  ran++;
  if (problems.length) process.exitCode = 1;
  console.log(
    problems.length
      ? `✖ ${name}:\n  ${problems.join('\n  ')}`
      : `✔ ${name}: your own textures show, stay on the device, and can be forgotten`,
  );
}
server.close();
if (!ran) {
  console.log('No browser launched');
  process.exitCode = 1;
}
