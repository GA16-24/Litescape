// node --test web-dev/shapes.test.mjs — Litescape's own block shapes.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { allStates, tableFor } from '../src/client/resources/web/shapes/index.js';

const state = (text) => {
  const [, id, props] = /^(\w+)(?:\[(.*)\])?$/.exec(text);
  return {
    id: `minecraft:${id}`,
    properties: Object.fromEntries(props ? props.split(',').map((p) => p.split('=')) : []),
  };
};
const entry = (text) => Object.values(tableFor([state(text)]).states)[0];
const corners = (q) => [0, 1, 2, 3].map((k) => q.slice(5 + k * 5, 10 + k * 5));
/** The space a shape takes up: [x0, y0, z0, x1, y1, z1] in pixels. */
const bounds = (quads) =>
  [Math.min, Math.max].flatMap((edge) =>
    [0, 1, 2].map((c) => edge(...quads.flatMap((q) => corners(q).map((v) => v[c] * 16)))),
  );

test('every state of every block is a table entry the viewer can draw', () => {
  const { states, tex } = tableFor(allStates());
  assert.ok(Object.keys(states).length > 35000);
  for (const [key, e] of Object.entries(states)) {
    if (e.air) continue;
    for (const f of ['opaque', 'selfCull', 'spawnOn', 'spawnIn', 'open', 'collides'])
      assert.equal(typeof e[f], 'boolean', `${key} ${f}`);
    assert.ok(e.light >= 0 && e.light <= 15, key);
    for (const q of e.q) {
      assert.equal(q.length, 25, key);
      assert.ok(q.every(Number.isFinite), key);
      assert.ok(tex[q[0]], key);
      // The block next to it hides a face on the edge. One looking in would flicker there, and one sticking out still shows.
      const onEdge = [0, 1, 2].some((c) => [0, 1].some((edge) => corners(q).every((v) => v[c] === edge)));
      const within = corners(q).every((v) => v.slice(0, 3).every((n) => n >= 0 && n <= 1));
      assert.equal(q[1] >= 0, onEdge && within, `${key} has a face that's hidden wrongly`);
      for (const [x, y, z, u, v] of corners(q)) {
        // A picture read past its edge shows whatever texture lies next to it.
        assert.ok(u >= 0 && u <= 1 && v >= 0 && v <= 1, `${key} reads ${tex[q[0]].id} at ${u}, ${v}`);
        assert.ok(
          [x, y, z].every((n) => n >= -1 && n <= 2),
          `${key} reaches ${x}, ${y}, ${z}`,
        );
      }
    }
  }
});

test("a cube's faces look out, and each is hidden by a solid block on its side", () => {
  const { q } = entry('stone');
  assert.deepEqual(q.map((f) => f[1]).sort(), [0, 1, 2, 3, 4, 5]);
  for (const f of q) {
    const [a, b, c] = corners(f);
    const [e1, e2] = [b, c].map((p) => [0, 1, 2].map((k) => p[k] - a[k]));
    const out = [0, 1, 2].map((k) => e1[(k + 1) % 3] * e2[(k + 2) % 3] - e1[(k + 2) % 3] * e2[(k + 1) % 3]);
    assert.deepEqual(
      out.map((n) => Math.round(n) + 0),
      [
        [0, -1, 0],
        [0, 1, 0],
        [0, 0, -1],
        [0, 0, 1],
        [-1, 0, 0],
        [1, 0, 0],
      ][f[1]],
    );
  }
});

test('shapes follow the state', () => {
  assert.deepEqual(bounds(entry('oak_slab[type=bottom]').q), [0, 0, 0, 16, 8, 16]);
  assert.deepEqual(bounds(entry('oak_slab[type=top]').q), [0, 8, 0, 16, 16, 16]);
  // The high half of a stair is toward where it faces.
  for (const [facing, want] of [
    ['north', [0, 0, 16, 8]],
    ['east', [8, 0, 16, 16]],
    ['south', [0, 8, 16, 16]],
    ['west', [0, 0, 8, 16]],
  ]) {
    const step = entry(`oak_stairs[facing=${facing},half=bottom,shape=straight]`).q.filter((q) =>
      corners(q).every((v) => v[1] === 1),
    );
    const [x0, , z0, x1, , z1] = bounds(step);
    assert.deepEqual([x0, z0, x1, z1], want, facing);
  }
  assert.deepEqual(bounds(entry('oak_fence[east=true]').q), [6, 0, 6, 16, 16, 10]);
  // A closed door stands along the side away from where it faces.
  assert.deepEqual(bounds(entry('oak_door[facing=north,open=false]').q), [0, 0, 13, 16, 16, 16]);
  assert.equal(entry('oak_slab[type=double]').opaque, true);
  assert.equal(entry('oak_slab[type=top]').opaque, false);
});

test('a shape turns with its block', () => {
  // An extended piston's body lies away from where it faces, and a wall torch reaches toward it.
  assert.deepEqual(bounds(entry('piston[facing=east,extended=true]').q), [0, 0, 0, 12, 16, 16]);
  assert.deepEqual(bounds(entry('piston[facing=up,extended=true]').q), [0, 0, 0, 16, 12, 16]);
  assert.deepEqual(bounds(entry('piston[facing=down,extended=true]').q), [0, 4, 0, 16, 16, 16]);
  const [x0, , z0, x1, , z1] = bounds(entry('wall_torch[facing=east]').q);
  assert.ok(x0 < 1 && x1 < 8 && z0 === 7 && z1 === 9, `${[x0, z0, x1, z1]}`);
  // Dust runs only to the sides it joins, and up the walls it climbs.
  assert.ok(bounds(entry('redstone_wire[north=side,south=side]').q)[4] < 1);
  assert.equal(bounds(entry('redstone_wire[north=up,south=side]').q)[4], 16);
});

test('patterns, sherds and text have somewhere to go', () => {
  for (const [block, picture, faces] of [
    ['red_banner', 'entity/banner/base', [6]],
    ['red_wall_banner', 'entity/banner/base', [6]],
    ['decorated_pot', 'entity/decorated_pot/decorated_pot_side', [1, 1, 1, 1]],
  ]) {
    const { states, tex } = tableFor([state(block)]);
    const [{ q, parts }] = Object.values(states);
    assert.deepEqual(
      parts.map(([, n]) => n),
      faces,
    );
    for (const [first, n] of parts)
      for (const f of q.slice(first, first + n)) assert.equal(tex[f[0]].id, `minecraft:${picture}`);
  }
  // A pot's sides: back, left, right, front.
  const pot = entry('decorated_pot[facing=north]');
  assert.deepEqual(
    pot.parts.map(([k]) => pot.q[k][4]),
    [2, 4, 5, 3],
  );
  const sign = entry('oak_wall_sign[facing=south]').sign;
  assert.equal(sign.length, 26);
  // The front's text is in front of the board, which hangs on the north side.
  assert.ok(sign[2] > 0.1 && sign[2] < 0.2, `${sign}`);
});

test('a waterlogged block holds water, and glass is see-through', () => {
  assert.equal(entry('oak_slab[waterlogged=true]').f.k, 'water');
  assert.equal(entry('oak_slab[waterlogged=false]').f, undefined);
  assert.ok(entry('red_stained_glass').q.every((q) => q[3] === 2));
  assert.ok(entry('stone').q.every((q) => q[3] === 0));
  assert.ok(entry('oak_leaves').q.every((q) => q[3] === 1 && q[2] > 0));
});

test('a straight glass pane shows its picture once, from edge to edge', () => {
  const wide = entry('glass_pane[north=true,south=true]').q.filter((q) => q[4] >= 4);
  for (const [, , z, u] of wide.flatMap(corners)) assert.equal(u, 1 - z);
  assert.equal(Math.min(...wide.flatMap(corners).map((v) => v[3])), 0);
});

test('states from older Minecraft and other mods', () => {
  // Left out properties take their default, and the entry lists them all.
  assert.equal(entry('oak_stairs[facing=east]').p, 'facing=east,half=bottom,shape=straight,waterlogged=false');
  assert.match(entry('cobblestone_wall[north=true,south=false]').p, /north=low,.*south=none/);
  assert.equal(entry('grass_path').n, 'minecraft:dirt_path');
  const { states, defaults } = tableFor([
    { Name: 'minecraft:oak_log', Properties: { axis: 'x' } },
    { Name: 'create:cogwheel', Properties: {} },
    { Name: 'minecraft:constructor' },
    { Name: 'minecraft:__proto__' },
  ]);
  assert.deepEqual(Object.keys(states), ['minecraft:oak_log[axis=x]']);
  assert.deepEqual(defaults, { 'minecraft:oak_log': 'axis=y' });
});
