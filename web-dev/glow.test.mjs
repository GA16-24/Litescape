// node --test web-dev/glow.test.mjs — a lit redstone torch's glow is an inside-out box round its head, one texel of
// red on each wall. Only back-face culling, as the game does, keeps its near walls from covering the head.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';

const read = (f) => readFileSync(new URL(f, import.meta.url), 'utf8');
const view = JSON.parse(read('../website/fixtures/view-sorter.json'));
const AXES = [
  [1, 0, 0],
  [-1, 0, 0],
  [0, 1, 0],
  [0, -1, 0],
  [0, 0, 1],
  [0, 0, -1],
];
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const sub = (a, b) => a.map((v, k) => v - b[k]);
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];

/** The glow quads of a palette entry: those that stretch a single texel, as [corners, front normal (three's CCW)]. */
function glowOf(entry) {
  return entry.q
    .map((q) => [0, 1, 2, 3].map((k) => q.slice(5 + k * 5, 10 + k * 5)))
    .filter((v) => {
      const us = v.map((p) => p[3]),
        vs = v.map((p) => p[4]);
      return (
        Math.abs(Math.max(...us) - Math.min(...us) - 1 / 16) < 1e-3 &&
        Math.abs(Math.max(...vs) - Math.min(...vs) - 1 / 16) < 1e-3
      );
    })
    .map((v) => [v.map((p) => p.slice(0, 3)), cross(sub(v[1], v[0]), sub(v[2], v[0]))]);
}

const lit = view.palette.filter(
  (e) =>
    (/redstone_wall_torch$/.test(e?.n) && /lit=true/.test(e.p)) ||
    (/comparator$/.test(e?.n) && /powered=true/.test(e.p)),
);

test('the block materials cull back faces, as the game draws blocks', () => {
  const block = read('../src/client/resources/web/app.js').match(/const materials = \[([\s\S]*?)\n\];/)[1];
  const [solid, translucent] = block.split('withHighlight(').slice(1);
  for (const m of [solid, translucent]) assert.doesNotMatch(m, /side:/, m);
});

test('from any side, the faces of a lit torch glow that face the eye are behind the head', () => {
  assert.ok(lit.length >= 2, 'the sorter has a lit wall torch and a powered comparator');
  for (const e of lit) {
    const glow = glowOf(e);
    assert.ok(glow.length >= 6, `${e.n}[${e.p}] has its glow box`);
    // Each torch's glow is six one-sided walls; its head is their middle.
    for (let t = 0; t < glow.length; t += 6) {
      const walls = glow.slice(t, t + 6);
      const pts = walls.flatMap(([v]) => v);
      const mid = [0, 1, 2].map((k) => pts.reduce((s, p) => s + p[k], 0) / pts.length);
      for (const eye of AXES) {
        const centre = (v) => [0, 1, 2].map((k) => v.reduce((s, p) => s + p[k], 0) / 4);
        const shown = walls.filter(([, n]) => dot(n, eye) > 0);
        assert.ok(
          shown.every(([v]) => dot(sub(centre(v), mid), eye) < 0),
          `${e.n} seen from ${eye}: a glow wall culled faces in front of the head`,
        );
        assert.ok(
          walls.some(([v]) => dot(sub(centre(v), mid), eye) > 0),
          `${e.n} seen from ${eye}: drawn two-sided, a wall would cover the head`,
        );
      }
    }
  }
});
