// Compares Litescape's own block shapes with the ones the game recorded on this computer, and prints how well they agree:
// node web-dev/shapes-check.mjs [version] [text in the blocks' names]. Needs ~/.litescape/blocks/<version> (open the game once
// with the mod). It looks at each block from six sides and prints shares, never the game's numbers.

import { homedir } from 'node:os';
import { join } from 'node:path';
import { blockTable } from '../desktop/farm.js';
import { allStates, tableFor } from '../src/client/resources/web/shapes/index.js';

const [version = '26.3', only = ''] = process.argv.slice(2);
const game = blockTable(join(homedir(), '.litescape', 'blocks', version));
if (!game) throw new Error(`No block table for ${version}: start Minecraft ${version} once with the mod`);
const own = tableFor(allStates());

const GRID = 16;
/** What a look at the block along an axis from the low (-1) or high (1) end meets, per pixel: [how far, textures, u, v]. */
function look(quads, tex, axis, end) {
  const [a, b] = [(axis + 1) % 3, (axis + 2) % 3];
  const out = new Array(GRID * GRID);
  for (const q of quads)
    for (const ks of [
      [0, 1, 2],
      [0, 2, 3],
    ]) {
      const [P, Q, R] = ks.map((k) => q.slice(5 + k * 5, 10 + k * 5));
      const area = (Q[a] - P[a]) * (R[b] - P[b]) - (Q[b] - P[b]) * (R[a] - P[a]);
      if (area * end <= 1e-7) continue; // edge on, or its back
      const id = tex[q[0]].id;
      const range = (c) => {
        const at = [P[c], Q[c], R[c]].map((n) => n * GRID);
        return [Math.max(0, Math.floor(Math.min(...at)) - 1), Math.min(GRID - 1, Math.ceil(Math.max(...at)))];
      };
      const [i0, i1] = range(a),
        [j0, j1] = range(b);
      for (let i = i0; i <= i1; i++)
        for (let j = j0; j <= j1; j++) {
          const [x, y] = [(i + 0.53) / GRID, (j + 0.47) / GRID];
          const m = ((x - P[a]) * (R[b] - P[b]) - (y - P[b]) * (R[a] - P[a])) / area;
          const n = ((Q[a] - P[a]) * (y - P[b]) - (Q[b] - P[b]) * (x - P[a])) / area;
          if (m < 0 || n < 0 || m + n > 1) continue;
          const mix = (c) => P[c] + m * (Q[c] - P[c]) + n * (R[c] - P[c]);
          const depth = mix(axis) * end;
          const was = out[i * GRID + j];
          if (was && Math.abs(was[0] - depth) < 1e-3) was[1].push(id);
          else if (!was || depth > was[0]) out[i * GRID + j] = [depth, [id], mix(3), mix(4)];
        }
    }
  return out;
}

const seen = new Map();
/** The shares of what's seen that agree: shape, then also texture, then also where in the texture. */
function agreement(mine, theirs) {
  const key = JSON.stringify([mine.map((q) => [own.tex[q[0]].id, ...q]), theirs.map((q) => [q[0], ...q])]);
  if (!seen.has(key)) {
    let all = 0;
    const ok = [0, 0, 0];
    for (const axis of [0, 1, 2])
      for (const end of [-1, 1]) {
        const A = look(mine, own.tex, axis, end),
          B = look(theirs, game.tex, axis, end);
        for (let i = 0; i < GRID * GRID; i++) {
          if (!A[i] && !B[i]) continue;
          all++;
          if (!A[i] || !B[i] || Math.abs(A[i][0] - B[i][0]) > 0.5 / 16) continue;
          ok[0]++;
          if (!A[i][1].some((t) => B[i][1].includes(t))) continue;
          ok[1]++;
          if (Math.abs(A[i][2] - B[i][2]) < 0.05 && Math.abs(A[i][3] - B[i][3]) < 0.05) ok[2]++;
        }
      }
    seen.set(
      key,
      ok.map((n) => (all ? n / all : 1)),
    );
  }
  return seen.get(key);
}

const blocks = new Map();
const facts = new Map();
const differs = (f, n) => (facts.get(f) ?? facts.set(f, new Set()).get(f)).add(n.slice(10));
let missing = 0;
for (const [key, g] of Object.entries(game.states)) {
  const o = Object.hasOwn(own.states, key) ? own.states[key] : null;
  if (!o) missing++;
  if (!o || g.air) continue;
  for (const f of ['i', 'be', 'opaque', 'selfCull', 'light', 'spawnOn', 'spawnIn', 'open', 'collides'])
    if (g[f] !== o[f]) differs(f, g.n);
  if (g.f?.k !== o.f?.k) differs('f', g.n);
  const seeThrough = (e) => e.q.some((q) => q[3] === 2);
  if (!g.fallback && g.q.length && seeThrough(g) !== seeThrough(o)) differs('see-through', g.n);
  // What the mod doesn't know it leaves out or draws as a plain box, so there's nothing to compare.
  if (g.fallback || !g.q.length) continue;
  const b = blocks.get(g.n) ?? blocks.set(g.n, { n: 0, sum: [0, 0, 0], whole: [0, 0, 0] }).get(g.n);
  b.n++;
  agreement(o.q, g.q).forEach((s, k) => {
    b.sum[k] += s;
    b.whole[k] += s > 0.99;
  });
}

const percent = (a, b) => `${((100 * a) / b).toFixed(1)}%`;
const total = [...blocks.values()].reduce((a, b) => a + b.n, 0);
console.log(`Minecraft ${version}: ${blocks.size} blocks, ${total} states compared, ${missing} states without a shape`);
['Shape', 'Shape and texture', 'Shape, texture and where in it'].forEach((name, k) => {
  const states = [...blocks.values()].reduce((a, b) => a + b.whole[k], 0);
  const whole = [...blocks.values()].filter((b) => b.whole[k] === b.n).length;
  const mean = [...blocks.values()].reduce((a, b) => a + b.sum[k] / b.n, 0);
  console.log(
    `${name}: ${percent(whole, blocks.size)} of blocks and ${percent(states, total)} of states agree; ${percent(mean, blocks.size)} of what's seen on average`,
  );
});
for (const [f, list] of facts) console.log(`"${f}" differs for ${list.size}: ${[...list].slice(0, 60).join(' ')}`);

console.log('\nThe blocks that agree least, by shape, then also texture, then also where in it:');
for (const [name, b] of [...blocks]
  .filter(([n, { n: states, sum }]) => n.includes(only) && (only || sum[1] / states < 0.99))
  .sort(([, x], [, y]) => x.sum[1] / x.n - y.sum[1] / y.n)
  .slice(0, 40))
  console.log(`  ${name.slice(10).padEnd(34)} ${b.sum.map((s) => percent(s, b.n).padStart(7)).join(' ')}`);
