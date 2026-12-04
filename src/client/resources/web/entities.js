// A view's entities: item frames in the game's own frame models with a flat icon of their item, and cheap shapes for
// paintings, armor stands and a small marker for anything else. Each shape and texture is one InstancedMesh, so a hall
// of 500 frames holding the same item takes three draw calls.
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
  item: new THREE.PlaneGeometry(1, 1),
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

const SHADE = [0.5, 1, 0.8, 0.8, 0.6, 0.6]; // mesher.js's, by the way a face looks
const Y_ROT = [0, 0, 180, 0, 90, 270]; // Direction.toYRot of the horizontal ones

/** ItemFrameRenderer's turn from the frame model, whose front looks north, to an entity facing `face`. */
function frameTurn(face) {
  const x = face === 0 ? 90 : face === 1 ? -90 : 0;
  const y = face < 2 ? 180 : 180 - Y_ROT[face];
  const rad = THREE.MathUtils.degToRad;
  return new THREE.Matrix4().makeRotationX(rad(x)).multiply(new THREE.Matrix4().makeRotationY(rad(y)));
}

/**
 * One sprite's quads of a frame model (the view's "frames": [sprite, cull, tint, layer, shade, 4 × (x, y, z, u, v)])
 * turned to face `face` around the block centre, shaded by the way each face ends up looking, as mesher.js shades.
 */
function frameGeometry(quads, face) {
  const turn = frameTurn(face);
  const pos = [],
    uv = [],
    col = [],
    idx = [];
  for (const q of quads) {
    const v = [0, 1, 2, 3].map((k) =>
      new THREE.Vector3(q[5 + k * 5], q[6 + k * 5], q[7 + k * 5]).subScalar(0.5).applyMatrix4(turn),
    );
    const n = v[1].clone().sub(v[0]).cross(v[2].clone().sub(v[0]));
    const [x, y, z] = [Math.abs(n.x), Math.abs(n.y), Math.abs(n.z)];
    const looks = y >= x && y >= z ? (n.y < 0 ? 0 : 1) : z >= x ? (n.z < 0 ? 2 : 3) : n.x < 0 ? 4 : 5;
    const s = SHADE[looks] ** 2.2;
    const base = pos.length / 3;
    v.forEach((p, k) => {
      pos.push(p.x, p.y, p.z);
      uv.push(q[8 + k * 5], 1 - q[9 + k * 5]);
      col.push(s, s, s);
    });
    idx.push(base, base + 1, base + 2, base, base + 2, base + 3);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  g.setIndex(idx);
  g.userData.own = true; // made for one group, so disposeGroup frees it
  return g;
}

/**
 * Where a frame's model and its item go, as ItemFrameRenderer puts them: the model at the centre of the frame's block,
 * the item half size against the frame's back, turned by its rotation in eighths (quarters for a map).
 */
export function framePlacement(e, origin) {
  const face = NORMALS[e.face] ? e.face : 2;
  const at = new THREE.Vector3(...e.pos.map((v, k) => v - origin[k])).addScaledVector(NORMALS[face], 0.46875);
  const model = new THREE.Matrix4().makeTranslation(at.x, at.y, at.z);
  const map = e.items?.[0]?.[0] === 'minecraft:filled_map';
  const turns = map ? ((e.rot || 0) % 4) * 2 : e.rot || 0;
  const item = model
    .clone()
    .multiply(frameTurn(face))
    .multiply(new THREE.Matrix4().makeTranslation(0, 0, 0.4375 - 1 / 64))
    .multiply(new THREE.Matrix4().makeRotationZ((turns * Math.PI) / 4))
    .multiply(new THREE.Matrix4().makeRotationY(Math.PI))
    .multiply(new THREE.Matrix4().makeScale(0.5, 0.5, 0.5));
  return { model, item, map, face };
}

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
export function entityGroup(entities, origin, { icons = {}, frames, texture, keep = () => true }) {
  const batches = new Map();
  const add = (key, geometry, material, e, m) => {
    if (!batches.has(key))
      batches.set(key, {
        geometry: typeof geometry === 'function' ? geometry() : geometry,
        material: material(),
        list: [],
        matrices: [],
      });
    const b = batches.get(key);
    b.list.push(e);
    b.matrices.push(m);
  };
  const flat = (color) => () => new THREE.MeshBasicMaterial({ color });
  const textured = (map) => () => new THREE.MeshBasicMaterial({ map, alphaTest: 0.5 });
  const lit = (map) => () => new THREE.MeshBasicMaterial({ map, alphaTest: 0.5, vertexColors: true });
  const sprites = new Map(); // frame kind -> its quads by sprite
  const spritesOf = (kind) => {
    if (!sprites.has(kind)) {
      const by = new Map();
      for (const q of frames[kind]) by.set(q[0], [...(by.get(q[0]) || []), q]);
      sprites.set(kind, by);
    }
    return sprites.get(kind);
  };
  for (const e of entities) {
    if (!Array.isArray(e.pos) || e.pos.length !== 3 || !keep(e)) continue; // a share's entities come from another player
    const m = placement(e, origin);
    const frame = /^minecraft:(glow_)?item_frame$/.exec(e.id);
    const at = frame && frames && framePlacement(e, origin);
    const kind = at && e.id + (at.map ? '_map' : '');
    if (at && frames[kind]) {
      for (const [sprite, quads] of spritesOf(kind)) {
        const map = texture(sprite);
        if (map) add(`${kind} ${at.face} ${sprite}`, () => frameGeometry(quads, at.face), lit(map), e, at.model);
      }
      const map = e.items && texture(icons[e.items[0][0]]);
      if (map) add(`item ${map.uuid}`, SHAPES.item, textured(map), e, at.item);
    } else if (frame) {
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

/** Frees a group entityGroup made; textures and shared shapes stay, since they're reused. */
export function disposeGroup(group) {
  for (const mesh of group.children) {
    mesh.material.dispose();
    if (mesh.geometry.userData.own) mesh.geometry.dispose();
    mesh.dispose();
  }
}
