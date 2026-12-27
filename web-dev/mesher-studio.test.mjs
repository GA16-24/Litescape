import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { setImmediate } from 'node:timers/promises';
import { fromDense, sections, set } from '../src/client/resources/web/sections.js';
import { studioBounds } from '../src/client/resources/web/studio-bounds.js';
import { LineSegments } from '../src/client/resources/web/vendor/three.module.min.js';

const src = readFileSync(new URL('../src/client/resources/web/mesher.js', import.meta.url), 'utf8');
const opts = { studio: true, maxFaces: Infinity, y0: 0, y1: 0, iso: -1, step: -1, filter: 'all', eye: [0, 0, 0] };

function mesher(split = false) {
  const out = [];
  const timers = [];
  const self = { postMessage: (m, transfer) => out.push(structuredClone(m, { transfer })) };
  // Make the worker yield after each chunk or keep the entire batch, independent of machine speed.
  let time = 0;
  const clock = { now: () => (time += split ? 100 : 0) };
  new Function('self', 'setTimeout', 'performance', src)(self, (fn) => timers.push(fn), clock);
  const send = (data) => self.onmessage({ data });
  const load = (gen, fault) => {
    const cells = new Uint16Array(65);
    cells[0] = 1;
    cells[64] = 2;
    const blocks = fromDense([65, 1, 1], cells);
    const q = new Float32Array(25);
    const pal = [{ air: true }, { q }, { q }];
    // Reading the second block's quads throws inside chunk(), after the first chunk was built.
    if (fault)
      Object.defineProperty(pal[2], fault, {
        configurable: true,
        get() {
          Object.defineProperty(this, fault, { value: fault === 'q' ? q : false });
          throw new RangeError('worker fault');
        },
      });
    send({ type: 'load', gen, sx: 65, sy: 1, sz: 1, blocks, pal, rects: [0, 0, 1, 1] });
  };
  const queue = (seq, overrides) => send({ type: 'mesh', seq, opts: { ...opts, ...overrides } });
  async function mesh(seq, overrides) {
    queue(seq, overrides);
    // Drain the worker turns even when it never sends a terminal message.
    while (timers.length) {
      timers.shift()();
      await setImmediate();
    }
    return out.splice(0);
  }
  return { load, mesh, queue, send };
}

test('Studio bounds include both ends, share resources and leave Measure and zones alone', () => {
  const template = new LineSegments();
  const updates = [];
  const bounds = studioBounds(template, (toggled) => updates.push(toggled));
  assert.equal(bounds.line.visible, false);
  assert.equal(bounds.line.geometry, template.geometry);
  assert.equal(bounds.line.material, template.material);
  const cell = { kind: 'box', min: [2, 3, 1], max: [2, 3, 1] };
  bounds.set(cell);
  assert.equal(bounds.line.visible, true);
  assert.deepEqual(bounds.line.position.toArray(), [2.5, 3.5, 1.5]);
  assert.deepEqual(bounds.line.scale.toArray(), [1, 1, 1]);
  bounds.set(structuredClone(cell));
  bounds.set({ ...cell, min: [0, 3, 0] });
  assert.deepEqual(bounds.line.position.toArray(), [1.5, 3.5, 1]);
  assert.deepEqual(bounds.line.scale.toArray(), [3, 1, 2]);
  bounds.set({ kind: 'all' });
  bounds.set(null);
  assert.equal(bounds.line.visible, false);
  assert.equal(bounds.box, null);
  assert.deepEqual(updates, [true, false, true]);
  assert.equal(template.visible, true);
  assert.deepEqual(template.position.toArray(), [0, 0, 0]);
});

test('a sparse roof across two chunks stays exact at a distance without filtering out the floor', async () => {
  const w = mesher();
  // Force the same coarse view as a distant large build. One textured top quad per plank.
  const detail = { kind: 'box', min: [62, 3, 0], max: [64, 3, 1] };
  const far = { y1: 127, lod: true, px: 1 };
  const plank = (mid) => ({
    mid,
    q: new Float32Array([mid, 1, -1, 0, 1, 0, 1, 0, 0, 0, 0, 1, 1, 0, 1, 1, 1, 1, 1, 1, 1, 1, 0, 1, 0]),
  });
  function load(gen, roof) {
    const blocks = sections([128, 128, 128], 2);
    for (let x = 62; x <= 64; x++)
      for (let z = 0; z < 2; z++) {
        set(blocks, x, 0, z, 1);
        set(blocks, x, 3, z, roof);
      }
    const pal = [{ air: true }, plank(0), plank(1)];
    w.send({ type: 'load', gen, sx: 128, sy: 128, sz: 128, blocks, pal, rects: [0, 0, 0.5, 1, 0.5, 0, 1, 1] });
  }
  const tops = (messages) =>
    messages
      .flatMap((m) =>
        (m.chunks || []).flatMap(({ groups: [g] }) =>
          Array.from({ length: g.idx.length / 6 }, (_, i) => [g.pos[i * 12 + 1] / 256, g.pid[i * 4], g.uv[i * 8]]),
        ),
      )
      .sort();
  const floor = Array(6).fill([1, 0, 0]);
  const original = [...floor, ...Array(6).fill([4, 0, 0])];
  load(1, 1);
  const distant = await w.mesh(1, far);
  assert.equal(distant[0].vis.length, 2 * 4096);
  assert.equal(
    distant[0].vis.reduce((a, b) => a + b),
    12,
  );
  const selected = await w.mesh(2, { ...far, detail });
  assert.ok(!selected.some((m) => m.vis));
  assert.deepEqual(tops(selected), original);
  assert.deepEqual(
    selected.flatMap((m) => m.chunks?.map((c) => c.c) ?? []),
    [0, 1],
  );
  load(2, 2);
  assert.deepEqual(tops(await w.mesh(3, { ...far, detail })), [...floor, ...Array(6).fill([4, 1, 32768])]);
  assert.deepEqual(tops(await w.mesh(4, { ...far, detail, y1: 0 })), floor);
  load(3, 1);
  assert.deepEqual(tops(await w.mesh(5, { ...far, detail })), original);
  assert.deepEqual(tops(await w.mesh(6, far)), tops(distant));
});

function failed(messages, gen, seq) {
  assert.deepEqual(
    messages.filter((m) => m.done || m.failed),
    [{ gen, seq, failed: true, error: true }],
  );
}

function complete(messages, gen, seq) {
  assert.ok(messages[0].vis);
  assert.ok(messages.every((m) => m.gen === gen && m.seq === seq && !m.failed));
  assert.deepEqual(
    messages.flatMap((m) => m.chunks?.map((c) => c.c) ?? []),
    [0, 1],
  );
  assert.equal(messages.at(-1).done, true);
}

test('an unlimited Studio copy that fails after a partial reply can restore the draft', async () => {
  const w = mesher(true);
  w.load(5, 'q');
  const copy = await w.mesh(10);
  assert.ok(copy[0].vis);
  assert.equal(copy[1].done, false);
  failed(copy, 5, 10);
  w.load(6);
  complete(await w.mesh(11), 6, 11);
});

test('a newer Studio sequence takes over between chunks without a stale terminal reply', async () => {
  const w = mesher(true);
  w.load(5, 'q');
  const replies = w.mesh(10);
  w.queue(11);
  failed(await replies, 5, 11);
  complete(await w.mesh(12), 5, 12);
});

test('loading the draft between chunks cancels the pending copy generation', async () => {
  const w = mesher(true);
  w.load(5, 'q');
  const replies = w.mesh(10);
  w.load(6);
  assert.ok(!(await replies).some((m) => m.done || m.failed));
  complete(await w.mesh(11), 6, 11);
});

test('copy and restore both report failure, and a retry rebuilds visibility and every chunk', async () => {
  const w = mesher();
  w.load(5, 'air');
  failed(await w.mesh(10), 5, 10);
  w.load(6, 'q');
  failed(await w.mesh(11), 6, 11);
  complete(await w.mesh(12), 6, 12);
});
