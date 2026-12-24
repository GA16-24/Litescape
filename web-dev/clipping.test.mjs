import assert from 'node:assert/strict';
import { test } from 'node:test';
import { updateNear } from '../src/client/resources/web/clipping.js';
import { PerspectiveCamera, Vector3 } from '../src/client/resources/web/vendor/three.module.min.js';

function fit(side) {
  const distance = (Math.max(2.5, (Math.sqrt(3) * side) / 2) / Math.sin(Math.PI / 8)) * 0.95;
  const camera = new PerspectiveCamera(45, 1, 0.1, distance * 20);
  updateNear(camera, distance);
  return { camera, distance };
}

test('zooming in after fitting opposite corners keeps the entire picked block in front of the near plane', () => {
  const { camera } = fit(1024);
  const target = new Vector3(1023.5, 1023.5, 1023.5);
  const direction = new Vector3(1, 0.75, 1.25).normalize();
  for (const distance of [14, 3.5, 1]) {
    camera.position.copy(target).addScaledVector(direction, distance);
    camera.lookAt(target);
    camera.updateMatrixWorld();
    updateNear(camera, camera.position.distanceTo(target));
    for (const east of [1023, 1024])
      for (const top of [1023, 1024])
        for (const south of [1023, 1024]) {
          const depth = new Vector3(east, top, south).project(camera).z;
          assert.ok(depth > -1 && depth < 1, `depth ${depth} at distance ${distance}`);
        }
  }
});

test('zooming closer than one block keeps the point under the cursor on the front face visible', () => {
  const { camera } = fit(1024);
  // A block centred at the origin, approached from the fitted direction (1, 0.75, 1.25).
  const face = new Vector3(0.4, 0.3, 0.5);
  camera.position.copy(face).setLength(0.77);
  camera.lookAt(0, 0, 0);
  camera.updateMatrixWorld();
  updateNear(camera, camera.position.length());
  const depth = face.project(camera).z;
  assert.ok(depth > -1 && depth < 1, `front face depth ${depth}`);
});

test('the projection updates only when the near plane changes', (t) => {
  const { camera, distance } = fit(1024);
  const update = t.mock.method(camera, 'updateProjectionMatrix');
  updateNear(camera, distance * 2);
  assert.equal(update.mock.callCount(), 0);
  updateNear(camera, 1);
  assert.equal(update.mock.callCount(), 1);
  updateNear(camera, 0.8);
  assert.equal(update.mock.callCount(), 1);
  updateNear(camera, distance);
  assert.equal(update.mock.callCount(), 2);
});

test('zooming back out restores the fitted depth precision and keeps distant blocks in range', () => {
  const { camera, distance } = fit(1024);
  const far = camera.far;
  const depth = (blocks) => Math.round(((new Vector3(0, 0, -blocks).project(camera).z + 1) / 2) * (2 ** 24 - 1));
  updateNear(camera, 3.5);
  assert.ok(depth(1700) < depth(1701));
  updateNear(camera, distance);
  assert.equal(camera.near, distance / 500);
  assert.equal(camera.far, far);
  assert.ok(depth(3000) < depth(3001));
  assert.ok(depth(3001) < 2 ** 24 - 1);
});

test('a small build retains its near plane even at minimum focus depth', () => {
  const { camera, distance } = fit(1);
  for (const zoom of [distance, 0.05, distance * 2]) {
    updateNear(camera, zoom);
    assert.equal(camera.near, 0.05);
  }
});
