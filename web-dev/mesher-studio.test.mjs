import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { setImmediate } from 'node:timers/promises';
import { fromDense } from '../src/client/resources/web/sections.js';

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
  const queue = (seq) => send({ type: 'mesh', seq, opts });
  async function mesh(seq) {
    queue(seq);
    // Drain the worker turns even when it never sends a terminal message.
    while (timers.length) {
      timers.shift()();
      await setImmediate();
    }
    return out.splice(0);
  }
  return { load, mesh, queue };
}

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
