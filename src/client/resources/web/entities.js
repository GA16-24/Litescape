// A view's entities as cheap shapes: item frames with a flat icon of their item, paintings, armor stands, and a small
// marker for anything else. Each shape and texture is one InstancedMesh, so a hall of 500 frames holding the same item
// takes two draw calls.
import * as THREE from './vendor/three.module.min.js';

// Minecraft's 3D direction order: down, up, north, south, west, east.
const NORMALS = [
  [0, -1, 0],
  [0, 1, 0],
  [0, 0, -1],
  [0, 0, 1],
  [-1, 0, 0],
  [1, 0, 0],
].map((v) => new THREE.Vector3(...v));
const Z = new THREE.Vector3(0, 0, 1);
const PX = 1 / 16;

/** Boxes merged into one geometry, positions only: the shapes are flat colored. */
function merged(...boxes) {
  const parts = boxes.map(([w, h, d, x, y, z]) => new THREE.BoxGeometry(w, h, d).translate(x, y, z).toNonIndexed());
  const pos = parts.flatMap((g) => [...g.attributes.position.array]);
  const out = new THREE.BufferGeometry();
  out.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  return out;
}

const SHAPES = {
  frame: merged([12 * PX, 12 * PX, PX, 0, 0, 0]),
  icon: new THREE.PlaneGeometry(8 * PX, 8 * PX).translate(0, 0, PX / 2 + 0.002),
  painting: new THREE.PlaneGeometry(1, 1).translate(0, 0, PX / 2 + 0.002),
  // Base plate, pole, shoulders and neck, about the size of the game's.
  stand: merged(
    [12 * PX, PX, 12 * PX, 0, PX / 2, 0],
    [2 * PX, 22 * PX, 2 * PX, 0, 12 * PX, 0],
    [12 * PX, 3 * PX, 3 * PX, 0, 23.5 * PX, 0],
    [2 * PX, 7 * PX, 2 * PX, 0, 28.5 * PX, 0],
  ),
  marker: new THREE.BoxGeometry(0.5, 0.5, 0.5).translate(0, 0.25, 0),
  dot: new THREE.OctahedronGeometry(0.2).translate(0, 0.3, 0),
};
const COLORS = { frame: 0x8b5a2b, glow: 0x3fb0a0, stand: 0xb08850, dot: 0x6e8bff };

/** Where an entity's shape goes: at its position, turned to face its direction or by its yaw (0 faces south). */
export function placement(e, origin) {
  const m = new THREE.Matrix4();
  const q = new THREE.Quaternion();
  if (e.face != null) q.setFromUnitVectors(Z, NORMALS[e.face] ?? Z);
  else q.setFromAxisAngle(new THREE.Vector3(0, 1, 0), THREE.MathUtils.degToRad(-(e.yaw || 0)));
  const scale = e.art ? new THREE.Vector3(e.art[1], e.art[2], 1) : new THREE.Vector3(1, 1, 1);
  return m.compose(new THREE.Vector3(...e.pos.map((v, k) => v - origin[k])), q, scale);
}

/**
 * The entities `keep` lets through as a Group of InstancedMeshes; each mesh's userData.list holds its entities in
 * instance order, for picking. `icons` maps item ids to sprites, and `texture(sprite)` gives a THREE.Texture or null.
 */
export function entityGroup(entities, origin, { icons = {}, texture, keep = () => true }) {
  const batches = new Map();
  const add = (key, geometry, material, e, m) => {
    if (!batches.has(key)) batches.set(key, { geometry, material: material(), list: [], matrices: [] });
    const b = batches.get(key);
    b.list.push(e);
    b.matrices.push(m);
  };
  const flat = (color) => () => new THREE.MeshBasicMaterial({ color });
  const textured = (map) => () => new THREE.MeshBasicMaterial({ map, alphaTest: 0.5 });
  for (const e of entities) {
    if (!Array.isArray(e.pos) || e.pos.length !== 3 || !keep(e)) continue; // a share's entities come from another player
    const m = placement(e, origin);
    const frame = /^minecraft:(glow_)?item_frame$/.exec(e.id);
    if (frame) {
      add(frame[1] ? 'glow' : 'frame', SHAPES.frame, flat(frame[1] ? COLORS.glow : COLORS.frame), e, m);
      const map = e.items && texture(icons[e.items[0][0]]);
      if (map) add(`icon ${map.uuid}`, SHAPES.icon, textured(map), e, m);
    } else if (e.art && texture(e.art[0])) {
      const map = texture(e.art[0]);
      add(`art ${map.uuid}`, SHAPES.painting, textured(map), e, m);
    } else if (e.id === 'minecraft:armor_stand') add('stand', SHAPES.stand, flat(COLORS.stand), e, m);
    else {
      const map = texture(icons[e.id]);
      if (map) add(`marker ${map.uuid}`, SHAPES.marker, textured(map), e, m);
      else add('dot', SHAPES.dot, flat(COLORS.dot), e, m);
    }
  }
  const group = new THREE.Group();
  for (const b of batches.values()) {
    const mesh = new THREE.InstancedMesh(b.geometry, b.material, b.list.length);
    for (const [i, m] of b.matrices.entries()) mesh.setMatrixAt(i, m);
    mesh.computeBoundingSphere();
    mesh.userData.list = b.list;
    group.add(mesh);
  }
  return group;
}

/** The nearest entity the ray hits, as { e, distance }, or null. */
export function pickEntity(group, raycaster) {
  const [hit] = raycaster.intersectObjects(group.children, false);
  return hit ? { e: hit.object.userData.list[hit.instanceId], distance: hit.distance } : null;
}

/**
 * Whether a picked entity is what the pointer is on rather than the block `hit` the voxel walk found: it stands in that
 * block (a minecart on its rail, a boat in water) or the ray reaches it first (a frame in front of its wall).
 */
export function beats({ e, distance }, hit, ray, origin) {
  if (!hit) return true;
  const at = [hit.x, hit.y, hit.z];
  if (e.pos.every((v, k) => Math.floor(v - origin[k] + 1e-6) === at[k])) return true;
  const min = new THREE.Vector3(...at);
  const enter = ray.intersectBox(new THREE.Box3(min, min.clone().addScalar(1)), new THREE.Vector3());
  return !enter || distance < ray.origin.distanceTo(enter);
}

/** Frees a group entityGroup made; textures stay, since the caller caches them. */
export function disposeGroup(group) {
  for (const mesh of group.children) {
    mesh.material.dispose();
    mesh.dispose();
  }
}
