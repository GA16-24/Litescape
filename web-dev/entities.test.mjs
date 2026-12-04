// node --test web-dev/entities.test.mjs — the entity shapes the 3D view draws, and how few meshes they take.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { beats, entityGroup, pickEntity, placement } from '../src/client/resources/web/entities.js';
import * as THREE from '../src/client/resources/web/vendor/three.module.min.js';

const textures = new Map();
const texture = (sprite) => {
  if (!sprite) return null;
  if (!textures.has(sprite)) textures.set(sprite, new THREE.Texture());
  return textures.get(sprite);
};
// The game's frame models as the website's Item Sorter recorded them.
const { frames } = JSON.parse(readFileSync(new URL('../website/fixtures/view-sorter.json', import.meta.url), 'utf8'));
const icons = {
  'minecraft:diamond': 'minecraft:item/diamond',
  'minecraft:chest_minecart': 'minecraft:item/chest_minecart',
};

test('500 item frames holding the same item are three meshes, one draw call each', () => {
  const hall = Array.from({ length: 500 }, (_, i) => ({
    id: 'minecraft:item_frame',
    pos: [i % 25, Math.floor(i / 25), 0.03],
    face: 3,
    items: [['minecraft:diamond', 1]],
  }));
  const g = entityGroup(hall, [0, 0, 0], { icons, frames, texture });
  assert.deepEqual(
    g.children.map((m) => [m.isInstancedMesh, m.count]),
    [
      [true, 500],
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

const DIRS = [
  [0, -1, 0],
  [0, 1, 0],
  [0, 0, -1],
  [0, 0, 1],
  [-1, 0, 0],
  [1, 0, 0],
];
/** A frame hanging on the block at 4 4 4, facing `face`, as the game saves it: 1/32 out from that block's face. */
const hung = (face, extra) => ({
  id: 'minecraft:item_frame',
  face,
  pos: DIRS[face].map((n) => 4.5 + n * (0.5 + 1 / 32)),
  ...extra,
});
/** Every vertex the group draws for its first entity, by mesh, in view coordinates. */
function vertices(g) {
  return g.children.map((mesh) => {
    const m = new THREE.Matrix4();
    mesh.getMatrixAt(0, m);
    const p = mesh.geometry.attributes.position;
    return Array.from({ length: p.count }, (_, i) => new THREE.Vector3().fromBufferAttribute(p, i).applyMatrix4(m));
  });
}

test('a frame lies flat on the face it hangs on, 1/16 deep and 12/16 wide, whichever way it faces', () => {
  for (let face = 0; face < 6; face++) {
    const g = entityGroup([hung(face)], [0, 0, 0], { icons, frames, texture });
    const n = new THREE.Vector3(...DIRS[face]);
    const wall = 4.5 + 0.5 * (n.x + n.y + n.z); // the support's face, along the frame's axis
    const along = n.x ? 'x' : n.y ? 'y' : 'z';
    const across = n.x ? 'y' : 'x';
    const all = vertices(g).flat();
    const out = all.map((v) => (v[along] - wall) * (n.x + n.y + n.z));
    assert.ok(
      Math.min(...out) > -1e-4 && Math.max(...out) < 1 / 16 + 1e-4,
      `face ${face}: ${Math.min(...out)}..${Math.max(...out)}`,
    );
    const side = all.map((v) => v[across]);
    assert.ok(Math.abs(Math.max(...side) - Math.min(...side) - 0.75) < 1e-4, `face ${face} is 12/16 wide`);
  }
});

test('the item is half a block, its front face 1/64 in front of the rim as the game draws it, turned clockwise by eighths', () => {
  const e = hung(3, { items: [['minecraft:diamond', 1]], rot: 2 });
  const g = entityGroup([e], [0, 0, 0], { icons, frames, texture });
  const item = g.children.find((m) => m.userData.list[0] === e && m.geometry.type === 'PlaneGeometry');
  const m = new THREE.Matrix4();
  item.getMatrixAt(0, m);
  const p = item.geometry.attributes.position;
  const v = Array.from({ length: p.count }, (_, i) => new THREE.Vector3().fromBufferAttribute(p, i).applyMatrix4(m));
  const zs = v.map((w) => w.z - 5);
  assert.ok(
    zs.every((z) => Math.abs(z - 5 / 64) < 1e-6),
    `the item's front at ${zs[0]}, the rim at 1/16`,
  );
  const xs = v.map((w) => w.x);
  assert.ok(Math.abs(Math.max(...xs) - Math.min(...xs) - 0.5) < 1e-4, 'half a block wide');
  // Two eighths turn the item's top from up to the right, seen from the south it faces.
  const up = new THREE.Vector3(0, 1, 0).transformDirection(m);
  assert.ok(up.distanceTo(new THREE.Vector3(1, 0, 0)) < 1e-6, `top points ${up.toArray()}`);
});

test('a map hangs in the map frame, a whole block wide, and turns by quarters', () => {
  const e = hung(3, { items: [['minecraft:filled_map', 1]], rot: 1 });
  const g = entityGroup([e], [0, 0, 0], {
    icons: { 'minecraft:filled_map': 'minecraft:item/filled_map' },
    frames,
    texture,
  });
  const frame = vertices(g).slice(0, -1).flat();
  const xs = frame.map((v) => v.x);
  assert.ok(Math.abs(Math.max(...xs) - Math.min(...xs) - 1) < 1e-4, 'the map frame is a block wide');
  const m = new THREE.Matrix4();
  g.children.at(-1).getMatrixAt(0, m);
  const up = new THREE.Vector3(0, 1, 0).transformDirection(m);
  assert.ok(
    up.distanceTo(new THREE.Vector3(1, 0, 0)) < 1e-6,
    `rotation 1 is a quarter turn for a map: ${up.toArray()}`,
  );
});

test('a frame without a model in the view keeps the plate, and one with a bad facing hangs north', () => {
  const glow = entityGroup([{ ...hung(3), id: 'minecraft:glow_item_frame' }], [0, 0, 0], { icons, frames, texture });
  assert.equal(glow.children.length, 1, 'the sorter fixture has no glow frame model, so the old plate draws');
  const lost = { ...hung(2, { items: [['minecraft:diamond', 1]] }), face: 9 };
  for (const v of vertices(entityGroup([lost], [0, 0, 0], { icons, frames, texture })).flat())
    assert.ok([v.x, v.y, v.z].every(Number.isFinite), 'no NaN corner');
});

// A recorded look: a square in the item's own space, as Recorder.json writes it, centred on the item's origin.
const square = (tex, flags = 0, tint = -1, layer = 1) => [
  tex,
  flags,
  tint,
  layer,
  3,
  ...[-0.5, -0.5, 0, 0, 1, 0.5, -0.5, 0, 1, 1, 0.5, 0.5, 0, 1, 0, -0.5, 0.5, 0, 0, 0],
];
const atlas = { map: new THREE.Texture(), rects: { 'minecraft:item/diamond': [0.5, 0, 1, 0.25] } };
const looks = { d1: [square('minecraft:item/diamond')] };

test('500 frames holding the same recorded item share one mesh for it; another rotation is another mesh', () => {
  const hall = Array.from({ length: 500 }, (_, i) => ({
    id: 'minecraft:item_frame',
    pos: [i % 25, Math.floor(i / 25), 0.03],
    face: 3,
    rot: i < 400 ? 0 : 3,
    items: [['minecraft:diamond', 1]],
    held: 'd1',
  }));
  const g = entityGroup(hall, [0, 0, 0], { icons, frames, looks, atlas, texture });
  assert.deepEqual(
    g.children.map((m) => m.count),
    [500, 500, 400, 100],
  );
  assert.ok(g.children.slice(2).every((m) => m.material.map === atlas.map)); // the packed atlas, as blocks use
});

test("a recorded item sits where the game draws it: half size, 1/16 off the wall, turned by the frame's eighths", () => {
  const near = (v, x, y, z) => assert.ok(v.distanceTo(new THREE.Vector3(x, y, z)) < 1e-6, `${v.toArray()}`);
  for (const [rot, corner] of [
    [0, [4.75, 4.25]],
    [2, [4.25, 4.25]],
  ]) {
    const g = entityGroup([hung(3, { rot, items: [['minecraft:diamond', 1]], held: 'd1' })], [0, 0, 0], {
      looks,
      atlas,
      frames,
      texture,
    });
    const v = vertices(g).at(-1);
    // The square's first corner, (-0.5, -0.5) in the item, after the frame turns it to face south.
    near(v[0], ...corner, 5 + 1 / 16);
    const uv = g.children.at(-1).geometry.attributes.uv;
    near(new THREE.Vector3(uv.getX(0), uv.getY(0), 0), 0.5, 0.25, 0);
  }
});

test('translucent, two-sided and glowing parts get their own look; a look the atlas lacks falls back to the icon', () => {
  const parts = {
    p: [square('minecraft:item/diamond', 0, 0xff0000), square('minecraft:item/diamond', 3, -1, 2)],
    gone: [square('minecraft:item/diamond'), square('minecraft:item/emerald')],
  };
  const e = hung(3, { items: [['minecraft:diamond', 1]], held: 'p' });
  const g = entityGroup([e, hung(2, { items: [['minecraft:diamond', 1]], held: 'gone' })], [0, 0, 0], {
    icons,
    looks: parts,
    atlas,
    texture,
  });
  const [opaque, glass] = g.children.filter((m) => m.material.map === atlas.map);
  const icon = g.children.at(-1);
  assert.deepEqual(
    [opaque.material.transparent, opaque.material.side, glass.material.transparent, glass.material.side],
    [false, THREE.FrontSide, true, THREE.DoubleSide],
  );
  const c = (m) => [...m.geometry.attributes.color.array.slice(0, 3)].map((v) => Math.round(v * 100) / 100);
  assert.deepEqual(c(opaque), [0.61, 0, 0]); // red, shaded as a face looking north or south
  assert.deepEqual(c(glass), [1, 1, 1]); // glowing: unshaded
  assert.equal(icon.geometry.type, 'PlaneGeometry'); // one texture of two missing: the whole look falls back
  assert.equal(g.children.filter((m) => m.material.map === atlas.map).length, 2);
});

test('a recorded entity turns by its yaw or facing, sharing one mesh per quarter turn', () => {
  const near = (v, x, y, z) => assert.ok(v.distanceTo(new THREE.Vector3(x, y, z)) < 1e-6, `${v.toArray()}`);
  // One quad 1 block in front (south) of the entity's origin, as it was recorded.
  const front = [
    'minecraft:item/diamond',
    0,
    -1,
    1,
    3,
    ...[0, 0, 1, 0, 0, 1, 0, 1, 1, 0, 1, 1, 1, 1, 1, 0, 1, 1, 0, 1],
  ];
  const looks = { s1: [front] };
  const ents = [
    { id: 'minecraft:armor_stand', pos: [5, 0, 5], yaw: 90, look: 's1' },
    { id: 'minecraft:armor_stand', pos: [9, 0, 5], yaw: 95, look: 's1' },
    { id: 'minecraft:painting', pos: [5, 2, 5], face: 2, look: 's1', art: ['minecraft:painting/kebab', 1, 1] },
  ];
  const g = entityGroup(ents, [0, 0, 0], { looks, atlas, texture });
  assert.deepEqual(
    g.children.map((m) => m.count),
    [2, 1],
  );
  const at = (mesh, i) => {
    const m = new THREE.Matrix4();
    mesh.getMatrixAt(i, m);
    return new THREE.Vector3().fromBufferAttribute(mesh.geometry.attributes.position, 0).applyMatrix4(m);
  };
  near(at(g.children[0], 0), 4, 0, 5); // yaw 90 faces west
  const tilted = at(g.children[0], 1).sub(new THREE.Vector3(9, 0, 5));
  near(tilted, -Math.cos(THREE.MathUtils.degToRad(5)), 0, -Math.sin(THREE.MathUtils.degToRad(5)));
  near(at(g.children[1], 0), 5, 2, 4); // a painting facing north
  // A look that wasn't sent keeps the stand's own shape.
  const kept = entityGroup([{ ...ents[0], look: 'gone' }], [0, 0, 0], { looks, atlas, texture });
  assert.equal(kept.children.length, 1);
  assert.ok(!kept.children[0].geometry.userData.own);
});
