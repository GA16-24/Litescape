// node --test web-dev/entities.test.mjs — the entity shapes the 3D view draws, and how few meshes they take.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { beats, entityGroup, pickEntity, placement } from '../src/client/resources/web/entities.js';
import * as THREE from '../src/client/resources/web/vendor/three.module.min.js';

const textures = new Map();
const texture = (sprite) => {
  if (!sprite) return null;
  if (!textures.has(sprite)) textures.set(sprite, new THREE.Texture());
  return textures.get(sprite);
};
const icons = {
  'minecraft:diamond': 'minecraft:item/diamond',
  'minecraft:chest_minecart': 'minecraft:item/chest_minecart',
};

test('500 item frames holding the same item are two meshes, one draw call each', () => {
  const frames = Array.from({ length: 500 }, (_, i) => ({
    id: 'minecraft:item_frame',
    pos: [i % 25, Math.floor(i / 25), 0.03],
    face: 3,
    items: [['minecraft:diamond', 1]],
  }));
  const g = entityGroup(frames, [0, 0, 0], { icons, texture });
  assert.deepEqual(
    g.children.map((m) => [m.isInstancedMesh, m.count]),
    [
      [true, 500],
      [true, 500],
    ],
  );
});

test('each kind gets its shape; what the view hides and entities without a position are left out', () => {
  const entities = [
    { id: 'minecraft:glow_item_frame', pos: [0, 0, 0], face: 2 },
    { id: 'minecraft:painting', pos: [1, 1, 0], face: 2, art: ['minecraft:painting/kebab', 1, 1] },
    { id: 'minecraft:armor_stand', pos: [2, 0, 2], yaw: 90 },
    { id: 'minecraft:chest_minecart', pos: [3, 0, 3], yaw: 0 },
    { id: 'minecraft:marker', pos: [4, 0, 4] },
    { id: 'minecraft:item_frame', face: 2 },
    { id: 'minecraft:armor_stand', pos: [5, 9, 5], yaw: 0 },
  ];
  const g = entityGroup(entities, [0, 0, 0], { icons, texture, keep: (e) => e.pos[1] < 5 });
  assert.deepEqual(
    g.children.map((m) => m.userData.list.map((e) => e.id)),
    [
      ['minecraft:glow_item_frame'],
      ['minecraft:painting'],
      ['minecraft:armor_stand'],
      ['minecraft:chest_minecart'],
      ['minecraft:marker'],
    ],
  );
});

test('a frame faces out of its wall, a painting is as big as its art, and yaw 90 turns to face west', () => {
  const front = (m) => new THREE.Vector3(0, 0, 1).transformDirection(m);
  const near = (v, x, y, z) => assert.ok(v.distanceTo(new THREE.Vector3(x, y, z)) < 1e-6, `${v.toArray()}`);
  near(front(placement({ pos: [10, 20, 30], face: 4 }, [10, 20, 30])), -1, 0, 0);
  near(
    new THREE.Vector3().setFromMatrixPosition(placement({ pos: [10.5, 20, 30.03], face: 3 }, [10, 20, 30])),
    0.5,
    0,
    0.03,
  );
  const art = placement({ pos: [0, 0, 0], face: 2, art: ['minecraft:painting/fighters', 4, 2] }, [0, 0, 0]);
  near(new THREE.Vector3().setFromMatrixScale(art), 4, 2, 1);
  near(front(placement({ pos: [0, 0, 0], yaw: 90 }, [0, 0, 0])), -1, 0, 0);
});

test('the pointer names an entity in its own block or in front of the block behind it, never through a wall', () => {
  // [entity, where the eye is, the block the voxel walk stops at, whether the entity wins]
  const cases = [
    [{ id: 'minecraft:item_frame', pos: [2.5, 1.5, 5.031], face: 3 }, [2.5, 1.5, 9], [2, 1, 4], true],
    [{ id: 'minecraft:item_frame', pos: [2.5, 1.5, 5.031], face: 3 }, [2.5, 1.5, -5], [2, 1, 4], false],
    [{ id: 'minecraft:armor_stand', pos: [2.5, 2, 2.5], yaw: 0 }, [2.5, -5, 2.5], [2, 1, 2], false],
    [{ id: 'minecraft:minecart', pos: [2.5, 2.0625, 2.5], yaw: 0 }, [6, 6, 6], [2, 2, 2], true],
  ];
  for (const [e, eye, [x, y, z], wins] of cases) {
    const g = entityGroup([e], [0, 0, 0], { texture: () => null });
    g.updateMatrixWorld(true);
    const ray = new THREE.Raycaster();
    const from = new THREE.Vector3(...eye);
    // Aimed a little above the position, where every shape has something (a marker's dot floats above it).
    ray.set(from, new THREE.Vector3(e.pos[0], e.pos[1] + 0.3, e.pos[2]).sub(from).normalize());
    const ent = pickEntity(g, ray);
    assert.ok(ent, `${e.id} from ${eye} is picked`);
    assert.equal(beats(ent, { x, y, z }, ray.ray, [0, 0, 0]), wins, `${e.id} from ${eye}`);
  }
});
