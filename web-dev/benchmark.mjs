// See docs/viewer-performance.md for the measurements and how to compare runs.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { createServer } from 'node:http';
import { cpus, release, tmpdir, totalmem } from 'node:os';
import { extname, join } from 'node:path';
import { parseArgs } from 'node:util';
import { chromium } from 'playwright-core';
import { drawPng, names } from '../open-look/look.mjs';
import { baselineSummary, compare, summarize } from './benchmark-report.mjs';

const {
  values: { profile, runs, baseline, inject, viewer, 'short-orbit': shortOrbit },
} = parseArgs({
  options: {
    profile: { type: 'string', default: 'city' },
    runs: { type: 'string', default: '5' },
    baseline: { type: 'string' },
    inject: { type: 'boolean', default: false },
    viewer: { type: 'string' },
    'short-orbit': { type: 'boolean', default: false },
  },
});
assert(['darwin', 'linux'].includes(process.platform), 'Browser RSS requires macOS or Linux ps');
assert(['city', 'perimeter', 'megabase'].includes(profile), 'Choose city, perimeter or megabase');
assert(Number.isSafeInteger(+runs) && +runs >= 3, 'Use at least three runs');
const version = shortOrbit ? 2 : 1;
const reference = baseline === undefined ? undefined : JSON.parse(readFileSync(baseline, 'utf8'));
const viewport = { width: 1280, height: 800 };
const frames = shortOrbit ? 20 : 120;
const start = performance.now();
const git = (...args) => execFileSync('git', args, { cwd: import.meta.dirname, encoding: 'utf8' }).trim();
const harness = git('rev-parse', 'HEAD');
if (viewer !== undefined) assert(/^[0-9a-f]{40}$/.test(viewer), 'Use a full viewer commit SHA');
const revision = viewer === undefined ? harness : git('rev-parse', '--verify', `${viewer}^{commit}`);
const dirty = !!git('status', '--porcelain');
const dir = mkdtempSync(join(tmpdir(), 'litescape-perf-'));
const file = join(dir, 'build.litematic');
let fixture, bytes;
try {
  fixture = JSON.parse(
    execFileSync(process.execPath, [join(import.meta.dirname, 'big-builds.mjs'), profile, '256', '256', '256', file]),
  );
  bytes = readFileSync(file);
  fixture.sha256 = createHash('sha256').update(bytes).digest('hex');
  fixture.seed = 12345;
} finally {
  rmSync(dir, { recursive: true, force: true });
}
if (baseline !== undefined) baselineSummary(reference, { version, fixture, frames });

// Append a probe only to the copy served here. The loading overlay disappears before the last chunk.
function probe(ready, controls, renderer) {
  const gl = renderer.getContext();
  const debug = gl.getExtension('WEBGL_debug_renderer_info');
  const gpu = gl.getParameter(debug ? debug.UNMASKED_RENDERER_WEBGL : gl.RENDERER);
  function check() {
    if (!ready()) return requestAnimationFrame(check);
    requestAnimationFrame(() => {
      if (gl.isContextLost() || !renderer.info.render.triangles) throw new Error('No rendered build');
      const [app] = performance.getEntriesByName(new URL('app.js', location).href);
      globalThis.loaded = { gpu, ms: performance.now(), cached: app.transferSize === 0 };
    });
  }
  requestAnimationFrame(check);
  globalThis.orbit = async ({ count, delay }) => {
    controls.enableDamping = false;
    controls.autoRotateSpeed = 3600 / count;
    controls.autoRotate = true;
    const times = [];
    let previous = renderer.info.render.frame;
    for (let i = 0; i <= count; i++) {
      await new Promise(requestAnimationFrame);
      const { frame, triangles } = renderer.info.render;
      if (gl.isContextLost() || !triangles || frame <= previous) throw new Error('Missing orbit frame');
      previous = frame;
      times.push(performance.now());
      if (delay && i % 10 === 0 && i < count) {
        const end = performance.now() + delay;
        while (performance.now() < end) {}
      }
    }
    controls.autoRotate = false;
    return times.slice(1).map((t, i) => t - times[i]);
  };
}

const root = '../src/client/resources/web';
const assets = new Map();
const paths =
  viewer === undefined ? git('ls-files', '-z', root) : git('ls-tree', '-rz', '--name-only', revision, '--', root);
for (const path of paths.split('\0').filter(Boolean)) {
  const asset =
    viewer === undefined
      ? readFileSync(join(import.meta.dirname, path))
      : execFileSync('git', ['cat-file', 'blob', `${revision}:./${path}`], {
          cwd: import.meta.dirname,
          maxBuffer: 16 << 20,
        });
  assets.set(path.slice(root.length), asset);
}
for (const name of names)
  assets.set(`/tex/${name.includes(':') ? name.replace(':', '/') : `minecraft/${name}`}.png`, drawPng(name));
assets.set(
  '/index.html',
  assets
    .get('/index.html')
    .toString()
    .replace('<head>', '<head><meta name="litescape-files" content="/build.litematic">'),
);
assets.set(
  '/app.js',
  `${assets.get('/app.js')}\n;(${probe})(() =>
  meshesShown > 0 && chunkMeshes.size && S.layerMode === 'all' && S.data?.nonAir === ${fixture.solid},
  controls, renderer);`,
);
const types = {
  '.html': 'text/html',
  '.js': 'text/javascript',
  '.css': 'text/css',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.json': 'application/json',
};
const server = createServer((req, res) => {
  if (req.headers.host !== `127.0.0.1:${server.address().port}`) return res.writeHead(403).end();
  const [pathname] = req.url.split('?');
  if (pathname === '/build.litematic') {
    res.setHeader('Cache-Control', 'no-store');
    if (inject) return setTimeout(() => res.end(bytes), 1500);
    return res.end(bytes);
  }
  if (!assets.has(pathname)) return res.writeHead(404).end();
  res.writeHead(200, {
    'Content-Type': types[extname(pathname)] || 'application/octet-stream',
    'Cache-Control': 'max-age=3600',
  });
  res.end(assets.get(pathname));
});

async function memory(browser) {
  const session = await browser.newBrowserCDPSession();
  const { processInfo } = await session.send('SystemInfo.getProcessInfo');
  const ids = processInfo.map((p) => p.id);
  const rss = execFileSync('ps', ['-o', 'rss=', '-p', ids.join(',')], { encoding: 'utf8' })
    .trim()
    .split(/\s+/)
    .map(Number);
  assert(rss.length === ids.length && rss.every((n) => n > 0), 'Incomplete browser RSS sample');
  return rss.reduce((a, b) => a + b) / 1024;
}

async function trial(url) {
  const browser = await chromium.launch({ channel: 'chromium' });
  const errors = [];
  try {
    const page = await browser.newPage({ viewport, locale: 'en-US', deviceScaleFactor: 1 });
    page.on('pageerror', (e) => errors.push(e.message));
    async function waitFor(key) {
      const result = await page.waitForFunction((name) => globalThis[name], key, {
        timeout: key === 'intervals' ? 150000 : 90000,
        polling: 100,
      });
      return result.jsonValue();
    }
    async function open(pass) {
      await page.goto(`${url}?${pass}`);
      return waitFor('loaded');
    }
    const cold = await open('cold');
    const warm = await open('warm');
    assert.equal(cold.cached, false, 'Expected a cold viewer');
    assert.equal(warm.cached, true, 'Viewer assets did not warm up');
    assert.equal(warm.gpu, cold.gpu);
    await page.evaluate(
      (args) => {
        globalThis.orbit(args).then((times) => {
          globalThis.intervals = times;
        });
      },
      { count: frames, delay: inject ? 250 : 0 },
    );
    const intervals = await waitFor('intervals');
    const rssMiB = await memory(browser);
    assert.deepEqual(errors, []);
    return {
      gpu: warm.gpu,
      browser: browser.version(),
      sample: { coldMs: cold.ms, warmMs: warm.ms, intervals, rssMiB },
    };
  } catch (error) {
    if (errors.length) console.error(errors);
    throw error;
  } finally {
    await browser.close();
  }
}

const samples = [];
let environment;
await new Promise((done) => server.listen(0, '127.0.0.1', done));
try {
  for (let i = 0; i < +runs; i++) {
    const { gpu, browser, sample } = await trial(`http://127.0.0.1:${server.address().port}/index.html`);
    const machine = {
      os: process.platform,
      kernel: release(),
      arch: process.arch,
      cpu: cpus()[0].model,
      cores: cpus().length,
      ram: totalmem(),
      node: process.version,
      browser,
      gpu,
      viewport,
      frames,
    };
    environment ??= machine;
    assert.deepEqual(machine, environment);
    samples.push(sample);
    console.error(profile, i + 1, sample.coldMs, sample.warmMs, sample.rssMiB);
  }
} finally {
  server.close();
}
const report = {
  version,
  harness,
  revision,
  dirty,
  fixture,
  environment,
  inject,
  samples,
  summary: summarize(samples, frames),
  seconds: (performance.now() - start) / 1000,
};
if (baseline !== undefined) report.comparison = compare(reference, report);
console.log(JSON.stringify(report, null, 2));
