// Run with: node --test desktop/bounds.test.mjs
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { fits } from './bounds.js';

const primary = { bounds: { x: 0, y: 0, width: 1920, height: 1080 } };
const right = { bounds: { x: 1920, y: 0, width: 1280, height: 1024 } };
const displays = [primary, right];

test('a window inside one display fits', () => {
  assert.ok(fits({ x: 100, y: 50, width: 1440, height: 900 }, displays));
  assert.ok(fits({ x: 2000, y: 40, width: 1000, height: 800 }, displays));
  assert.ok(fits({ ...primary.bounds }, displays));
});

test('a window snapped past an edge fits, by up to 16px', () => {
  assert.ok(fits({ x: 1921, y: 30, width: 1280, height: 945 }, displays)); // macOS: right edge 3201 on a display ending at 3200
  assert.ok(fits({ x: -7, y: 0, width: 974, height: 1047 }, displays)); // Windows: left half, invisible 7px border
  assert.ok(fits({ x: -16, y: -16, width: 1952, height: 1112 }, displays));
  assert.ok(!fits({ x: -17, y: 0, width: 800, height: 600 }, displays));
  assert.ok(!fits({ x: 1940, y: 30, width: 1280, height: 945 }, displays)); // right edge 3220
});

test('each edge gets exactly 16px on a display with a negative origin', () => {
  const screens = [primary, { bounds: { x: -1440, y: -240, width: 1440, height: 900 } }];
  const snapped = { x: -1456, y: -256, width: 1472, height: 932 };
  assert.ok(fits(snapped, screens));
  for (const past of [{ x: -1457 }, { y: -257 }, { width: 1473 }, { height: 933 }]) {
    assert.ok(!fits({ ...snapped, ...past }, screens), JSON.stringify(past));
  }
});

test('a window on an unplugged monitor, or across two, does not fit', () => {
  assert.ok(!fits({ x: 2000, y: 40, width: 1000, height: 800 }, [primary]));
  assert.ok(!fits({ x: 1500, y: 0, width: 1000, height: 800 }, displays));
  assert.ok(!fits({ x: 100, y: 50, width: 1440, height: 900 }, []));
});

test('a missing or garbled file does not fit', () => {
  for (const b of [
    null,
    undefined,
    'x',
    [],
    {},
    { x: 0, y: 0, width: 800 },
    { x: '0', y: 0, width: 800, height: 600 },
    { x: 0.5, y: 0, width: 800, height: 600 },
    { x: 0, y: 0, width: 0, height: 600 },
    { x: 0, y: 0, width: -800, height: 600 },
    { x: 0, y: 0, width: 800, height: 0 },
    { x: 0, y: 0, width: 800, height: 600.5 },
    { x: Number.NaN, y: 0, width: 800, height: 600 },
  ]) {
    assert.ok(!fits(b, displays), JSON.stringify(b));
  }
});
