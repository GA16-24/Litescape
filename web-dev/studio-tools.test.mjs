import assert from 'node:assert/strict';
import { test } from 'node:test';
import { blockSpan, pickVoxel } from '../src/client/resources/web/picking.js';
import { sections, set } from '../src/client/resources/web/sections.js';
import { replacementRequest, stepTarget, studioKey } from '../src/client/resources/web/studio-tools.js';
import * as THREE from '../src/client/resources/web/vendor/three.module.min.js';

const origin = [-6, 64, -3];
const roof = sections([13, 9, 7]);
for (let r = 0; r < 3; r++) for (let z = r; z < 7 - r; z++) for (let x = r; x < 13 - r; x++) set(roof, x, 6 + r, z, 1);
for (const x of [0, 12]) for (const z of [0, 6]) set(roof, x, 7, z, 1);

function pickCorner(yaw, x, offset = 0) {
  const camera = new THREE.PerspectiveCamera(40, 840 / 790, 0.01, 100);
  const center = new THREE.Vector3(6.5, 4.5, 3.5);
  const eye = new THREE.Vector3().setFromSphericalCoords(24, Math.PI / 2 - 0.36, yaw);
  camera.position.copy(center).add(eye);
  camera.lookAt(center);
  camera.updateMatrixWorld();
  const point = new THREE.Vector3(x + 0.5, 7.5, eye.z > 0 ? 6.5 : 0.5).project(camera);
  point.y -= (2 * offset) / 790;
  const hit = pickVoxel(new THREE.Raycaster(), camera, point, roof, roof.data);
  return [hit.x, hit.y, hit.z].map((n, i) => n + origin[i]);
}

test('the raised corners stay 13 × 1 × 1 apart by pointer and keyboard through rotation', () => {
  assert.equal(
    roof.data.reduce((n, block) => n + block, 0),
    177,
  );
  for (const yaw of [0.47, 1.05, -0.47, -1.05, 2.5, 3.7]) {
    const start = pickCorner(yaw, 0);
    const end = pickCorner(yaw, 12);
    assert.deepEqual(blockSpan(start, end).size, [13, 1, 1]);
    let aim = start;
    for (let i = 1; i <= 12; i++) {
      aim = stepTarget(aim, 'ArrowRight', origin, roof.size);
      assert.deepEqual(aim, [i - 6, 71, start[2]]);
    }
    assert.deepEqual(aim, end);
    assert.deepEqual(stepTarget(aim, 'ArrowRight', origin, roof.size), end);
  }
});

test('a lower, adjacent hit at an oblique angle can be corrected one axis at a time', () => {
  const miss = pickCorner(1.05, 0, 32);
  assert.deepEqual(miss, [-5, 70, 3]);
  const up = stepTarget(miss, 'PageUp', origin, roof.size);
  assert.deepEqual(up, [-5, 71, 3]);
  assert.deepEqual(stepTarget(up, 'ArrowLeft', origin, roof.size), pickCorner(1.05, 0));
  assert.deepEqual(stepTarget(up, 'PageDown', origin, roof.size), miss);
  assert.deepEqual(stepTarget(up, 'ArrowUp', origin, roof.size), [-5, 71, 2]);
});

test('only the canvas captures aim and pick keys, leaving native controls their Enter and arrow keys', () => {
  const state = { points: [], measuring: true };
  for (const key of ['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'PageUp', 'PageDown', 'Enter']) {
    assert.equal(studioKey({ key }, state, true), key === 'Enter' ? 'pick' : key);
    assert.equal(studioKey({ key }, state, false), undefined);
  }
  assert.equal(studioKey({ key: 'Escape' }, state, true), 'clear');
  const comparing = { points: [pickCorner(0.47, 0), pickCorner(0.47, 12)], original: true };
  assert.equal(studioKey({ key: 'Escape' }, comparing, true), 'compare');
  assert.equal(studioKey({ key: 'Escape' }, { points: [] }, true), undefined);
});

test('typing, IME confirmation, dialogs and the replacement picker suppress Studio shortcuts', () => {
  for (const key of ['r', 'm', 'c', 'Enter', 'PageDown', 'Escape', '/', 'k', 'z', 's']) {
    const e = { key, ctrlKey: ['k', 'z', 's'].includes(key) };
    for (const options of [
      { target: { isContentEditable: true } },
      { target: { closest: (selector) => selector.includes('input') } },
      { target: { closest: (selector) => selector.includes('dialog') } },
      { altKey: true },
      { isComposing: true },
      { keyCode: 229 },
      { defaultPrevented: true },
    ])
      assert.equal(studioKey({ ...e, ...options }, { points: [], measuring: true }, true), undefined);
    assert.equal(studioKey(e, { replacing: true }, true), undefined);
    assert.equal(studioKey(e, { busy: true }, true), undefined);
  }
});

test('Studio shortcuts follow the viewer layout and support both Mac and Ctrl modifiers', () => {
  assert.equal(studioKey({ key: 'м', code: 'KeyV' }, {}, true), 'select');
  for (const modifier of ['metaKey', 'ctrlKey']) {
    const mod = { [modifier]: true };
    assert.equal(studioKey({ ...mod, key: 'k' }, {}, true), 'search');
    assert.equal(studioKey({ ...mod, key: 'z' }, {}, true), 'undo');
    assert.equal(studioKey({ ...mod, key: 'Z', shiftKey: true }, {}, true), 'redo');
    assert.equal(studioKey({ ...mod, key: 's' }, {}, true), 'review');
    assert.equal(studioKey({ ...mod, key: 'r' }, {}, true), undefined);
  }
});

test('opposite corner is a canvas gesture only after a first cell', () => {
  const event = { key: 'Enter', shiftKey: true };
  const cell = { points: [], anchor: [-4, 71, 2] };
  assert.equal(studioKey(event, cell, true), 'extend');
  assert.equal(studioKey(event, cell, false), undefined);
  for (const state of [{}, { measuring: true }, { original: true }, { replacing: true }])
    assert.equal(studioKey(event, { ...cell, anchor: null, ...state }, true), undefined);
  assert.equal(studioKey({ key: 'Escape' }, cell, true), 'deselect');
  assert.equal(studioKey({ key: 'Escape' }, { ...cell, extending: true }, true), 'corner');
});

test('the preview owns canvas Enter and Escape, never IME, a native button or a modified Enter', () => {
  const state = { points: [], pending: true };
  assert.equal(studioKey({ key: 'Enter' }, state, true), 'apply');
  assert.equal(studioKey({ key: 'Escape' }, state, true), 'cancel');
  assert.equal(studioKey({ key: 'Enter' }, state, false), undefined);
  for (const options of [{ shiftKey: true }, { isComposing: true }, { keyCode: 229 }])
    assert.equal(studioKey({ key: 'Enter', ...options }, state, true), undefined);
});

test('a late catalog result and a late file check cannot follow a changed selection', async () => {
  const box = { kind: 'box', min: [0, 3, 0], max: [2, 3, 1] };
  const calls = [];
  const info = Promise.withResolvers();
  const check = Promise.withResolvers();
  const host = { blockInfo: () => info.promise, checkSource: () => check.promise };
  const session = {
    plan: (from, to, blocks, scope) => {
      calls.push([from, to, blocks.get(to), scope]);
      return { count: 6 };
    },
    apply: () => {
      calls.push('applied');
      return true;
    },
  };
  let version = 0;
  const start = () => {
    const ticket = version;
    return replacementRequest(host, session, {}, box, () => ticket === version);
  };
  const late = start().plan('oak', 'spruce');
  version++;
  info.resolve('block info');
  assert.equal(await late, null);
  assert.deepEqual(calls, []);
  const request = start();
  const plan = await request.plan('oak', 'spruce');
  const applying = request.apply(plan);
  version++;
  check.resolve();
  assert.equal(await applying, false);
  assert.deepEqual(calls, [['oak', 'spruce', 'block info', box]]);
});
