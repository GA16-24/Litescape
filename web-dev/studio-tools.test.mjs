import assert from 'node:assert/strict';
import { test } from 'node:test';
import { blockSpan, pickVoxel } from '../src/client/resources/web/picking.js';
import { sections, set } from '../src/client/resources/web/sections.js';
import { stepTarget } from '../src/client/resources/web/studio-tools.js';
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
