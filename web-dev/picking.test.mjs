import assert from 'node:assert/strict';
import { test } from 'node:test';
import { beats, entityGroup, pickEntity } from '../src/client/resources/web/entities.js';
import { Heads } from '../src/client/resources/web/heads.js';
import { pickVoxel } from '../src/client/resources/web/picking.js';
import { sections, set } from '../src/client/resources/web/sections.js';
import * as THREE from '../src/client/resources/web/vendor/three.module.min.js';

const center = new THREE.Vector2();
const origin = [0, 0, 0];

function blueprint(height, direction, near = -124, far = 124) {
  const camera = new THREE.OrthographicCamera(-1, 1, 1, -1, near, far);
  camera.position.set(0.5, height, 0.5);
  camera.up.set(0, 0, direction);
  camera.lookAt(0.5, height + direction, 0.5);
  camera.updateMatrixWorld();
  return camera;
}

function pick(ray, camera, ...layers) {
  const blocks = sections([1, 256, 1]);
  for (const layer of layers) set(blocks, 0, layer, 0, 1);
  return pickVoxel(ray, camera, center, blocks, blocks.data);
}

function carts(...heights) {
  const entities = heights.map((height) => ({ id: 'minecraft:chest_minecart', pos: [0.5, height, 0.5] }));
  return entityGroup(entities, origin, { texture: () => null });
}

for (const [side, camera, base, cart, wall, clipped] of [
  ['top', blueprint(6.706, -1), 0, 19.5, 24, 255],
  ['bottom', blueprint(249.294, 1), 255, 236.5, 231, 0],
]) {
  test(`Blueprint ${side} picks the visible cart behind the eye, but not through a wall`, () => {
    const ray = new THREE.Raycaster();
    const hit = pick(ray, camera, base, clipped);
    assert.equal(hit.y, base);
    const entity = pickEntity(carts(cart, clipped), ray);
    assert.equal(entity.e.pos[1], cart);
    assert.ok(beats(entity, hit, ray.ray, origin));
    const cover = pick(ray, camera, base, wall, clipped);
    assert.equal(cover.y, wall);
    assert.equal(beats(entity, cover, ray.ray, origin), false);
  });
}

test('both clip planes bound the walk and mesh tests even when the volume spans the whole ray', () => {
  const ray = new THREE.Raycaster();
  const camera = blueprint(100, -1, -10, 20);
  assert.equal(pick(ray, camera, 120, 75), null);
  assert.equal(pickEntity(carts(120, 75), ray), null);
  assert.equal(pick(ray, camera, 79, 80, 110).y, 80);
  assert.equal(pick(ray, camera, 79), null);
  assert.equal(pick(ray, blueprint(266, -1, -10, 10), 255), null);
  assert.equal(pick(ray, blueprint(-10, -1, -10, 10), 0), null);
  pick(ray, camera);
  const head = new THREE.InstancedMesh(new THREE.BoxGeometry(), new THREE.MeshBasicMaterial(), 1);
  const player = { name: 'Alice' };
  for (const height of [120, 105, 75]) {
    head.position.set(0.5, height, 0.5);
    head.updateMatrixWorld();
    assert.equal(Heads.prototype.pick.call({ head, list: [player] }, ray), height === 105 ? player : null);
  }
});

test('returning to perspective restores its eye origin and unbounded reach', () => {
  const ray = new THREE.Raycaster();
  pick(ray, blueprint(100, -1, -10, 20));
  const camera = new THREE.PerspectiveCamera(45, 1, 0.05, 150);
  camera.position.set(0.5, 100, 0.5);
  camera.up.set(0, 0, -1);
  camera.lookAt(0.5, 0, 0.5);
  camera.updateMatrixWorld();
  assert.equal(pick(ray, camera, 110, 0).y, 0);
  assert.ok(ray.ray.origin.equals(camera.position));
  assert.equal(ray.far, Infinity);
  assert.equal(pickEntity(carts(110, 5), ray).e.pos[1], 5);
});
