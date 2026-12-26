import { slot } from './sections.js';

type Point = readonly [number, number, number];
type Vector = { toArray(): Point };
type Camera = { isOrthographicCamera?: boolean; near: number; far: number };
type Pointer = { x: number; y: number };
type Raycaster = {
  setFromCamera(ndc: Pointer, camera: Camera): void;
  ray: { origin: Vector; direction: Vector; recast(distance: number): void };
  far: number;
};

export function pickVoxel(
  raycaster: Raycaster,
  camera: Camera,
  ndc: Pointer,
  sections: Parameters<typeof slot>[0],
  visible: Uint8Array | Uint16Array,
) {
  raycaster.setFromCamera(ndc, camera);
  if (camera.isOrthographicCamera) {
    raycaster.ray.recast(camera.near);
    raycaster.far = camera.far - camera.near;
  } else {
    raycaster.far = Infinity;
  }
  const { origin, direction } = raycaster.ray;
  const size = sections.size;
  const [sx, sy, sz] = size;
  const start = origin.toArray();
  const delta = direction.toArray();
  let face = -1;
  let enter = 0;
  let exit = raycaster.far;
  for (let axis = 0; axis < 3; axis++) {
    if (Math.abs(delta[axis]) < 1e-9) {
      if (start[axis] < 0 || start[axis] > size[axis]) return null;
      continue;
    }
    const low = -start[axis] / delta[axis];
    const high = (size[axis] - start[axis]) / delta[axis];
    const entry = Math.min(low, high);
    if (entry >= enter) {
      enter = entry;
      face = axis;
    }
    exit = Math.min(exit, Math.max(low, high));
  }
  if (enter > exit || (camera.isOrthographicCamera && enter === exit)) return null;
  if (!camera.isOrthographicCamera) enter += 1e-4;
  const cell = start.map((value, axis) => {
    const entry = value + delta[axis] * enter;
    const index = delta[axis] < 0 ? Math.ceil(entry) - 1 : Math.floor(entry);
    return Math.min(size[axis] - 1, Math.max(0, index));
  });
  const step = delta.map((value) => (value > 0 ? 1 : -1));
  const next = delta.map((value, axis) =>
    Math.abs(value) < 1e-9 ? Infinity : (cell[axis] + Number(value > 0) - start[axis]) / value,
  );
  const stride = delta.map((value) => (Math.abs(value) < 1e-9 ? Infinity : Math.abs(1 / value)));
  for (let count = 0; count < sx + sy + sz + 3; count++) {
    const index = (cell[1] * sz + cell[2]) * sx + cell[0];
    if (visible[slot(sections, index)]) {
      // The cell across the face can be outside the volume. A ray starting inside the block crossed no face.
      const front = face < 0 ? null : cell.map((v, i) => (i === face ? v - step[i] : v));
      return { x: cell[0], y: cell[1], z: cell[2], i: index, front };
    }
    const axis = next[0] < next[1] ? (next[0] < next[2] ? 0 : 2) : next[1] < next[2] ? 1 : 2;
    if (next[axis] >= raycaster.far) return null;
    face = axis;
    cell[axis] += step[axis];
    if (cell[axis] < 0 || cell[axis] >= size[axis]) return null;
    next[axis] += stride[axis];
  }
  return null;
}

export function blockSpan(from: Point, to: Point) {
  const delta = to.map((v, i) => v - from[i]);
  return { delta, size: delta.map((v) => Math.abs(v) + 1) };
}
