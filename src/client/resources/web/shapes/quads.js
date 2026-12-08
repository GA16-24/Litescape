// The kit the block shapes are built with. Positions are in pixels, 16 to a block, with x east, y up and z south. A
// quad is { t: texture, v: four corners of [x, y, z, u, v], tint, flat }, counterclockwise seen from outside.

const FACES = 'dunswe';
const STEP = [
  [0, -1, 0],
  [0, 1, 0],
  [0, 0, -1],
  [0, 0, 1],
  [-1, 0, 0],
  [1, 0, 0],
];

/** The corners of a box's face and the part of the texture that lies over it when the texture covers the whole block's side. */
function side(f, [x0, y0, z0, x1, y1, z1]) {
  switch (f) {
    case 'd':
      return [x0, y0, z1, x0, y0, z0, x1, y0, z0, x1, y0, z1, [x0, 16 - z1, x1, 16 - z0]];
    case 'u':
      return [x0, y1, z0, x0, y1, z1, x1, y1, z1, x1, y1, z0, [x0, z0, x1, z1]];
    case 'n':
      return [x1, y1, z0, x1, y0, z0, x0, y0, z0, x0, y1, z0, [16 - x1, 16 - y1, 16 - x0, 16 - y0]];
    case 's':
      return [x0, y1, z1, x0, y0, z1, x1, y0, z1, x1, y1, z1, [x0, 16 - y1, x1, 16 - y0]];
    case 'w':
      return [x0, y1, z0, x0, y0, z0, x0, y0, z1, x0, y1, z1, [z0, 16 - y1, z1, 16 - y0]];
    default:
      return [x1, y1, z1, x1, y0, z1, x1, y0, z0, x1, y1, z0, [16 - z1, 16 - y1, 16 - z0, 16 - y0]];
  }
}

/** One face: `skin` is a texture, or [texture, [u0, v0, u1, v1] in pixels, quarter turns of the picture clockwise]. */
function face(f, at, skin, look) {
  const c = side(f, at);
  const [t, uv = c[12], turns = 0] = Array.isArray(skin) ? skin : [skin];
  const [u0, v0, u1, v1] = uv ?? c[12];
  const corners = [
    [u0, v0],
    [u0, v1],
    [u1, v1],
    [u1, v0],
  ];
  const v = [0, 1, 2, 3].map((k) => [c[k * 3], c[k * 3 + 1], c[k * 3 + 2], ...corners[(k + turns) % 4]]);
  return { t, v, ...look };
}

/**
 * A box from corner to corner, [x0, y0, z0, x1, y1, z1]. `skin` is one texture for all six faces, or an object naming
 * faces: d, u, n, s, w, e, or `side` and `end` for the ones not named. A face nothing names isn't drawn.
 * `look` is added to every quad: { tint: 0xRRGGBB, flat: true for one that isn't shaded by its direction }.
 */
export function box(at, skin, look) {
  const one = typeof skin === 'string' || Array.isArray(skin);
  const out = [];
  for (const f of FACES) {
    const s = one ? skin : f in skin ? skin[f] : f === 'd' || f === 'u' ? skin.end : skin.side;
    if (s) out.push(face(f, at, s, look));
  }
  return out;
}

export const cube = (skin, look) => box([0, 0, 0, 16, 16, 16], skin, look);

const each = (quads, move) => quads.map((q) => ({ ...q, v: q.v.map(([x, y, z, u, v]) => [...move(x, y, z), u, v]) }));

const QUARTERS = { north: 0, east: 1, south: 2, west: 3 };

/** A shape made facing north, turned to face another way. */
export function turn(quads, facing) {
  const q = QUARTERS[facing] ?? facing;
  if (q % 4 === 0) return quads;
  return turn(
    each(quads, (x, y, z) => [16 - z, y, x]),
    q - 1,
  );
}

/** A shape made pointing up, laid down to point north. */
export const lay = (quads) => each(quads, (x, y, z) => [x, z, 16 - y]);

/** A shape made pointing up, pointed along one of the six directions. */
export const point = (quads, facing) =>
  facing === 'up' ? quads : facing === 'down' ? lay(lay(quads)) : turn(lay(quads), facing);
/** A shape made upright, along an axis. */
export const along = (quads, axis) => (axis === 'y' ? quads : axis === 'z' ? lay(quads) : turn(lay(quads), 'east'));

/** The way a quad faces: an index into down, up, north, south, west, east, the nearest one for a slanted quad. */
function facing(v) {
  const e = (k, c) => v[k][c] - v[0][c];
  const n = [0, 1, 2].map((c) => e(1, (c + 1) % 3) * e(2, (c + 2) % 3) - e(1, (c + 2) % 3) * e(2, (c + 1) % 3));
  const [x, y, z] = n.map(Math.abs);
  return y >= x - 1e-6 && y >= z - 1e-6 ? +(n[1] > 0) : z >= x - 1e-6 ? 2 + +(n[2] > 0) : 4 + +(n[0] > 0);
}

const round = (n) => Math.round(n * 10000) / 10000 + 0;

/**
 * A quad as the viewer takes it: [texture, cull, tint, layer, shade, then x, y, z, u, v for each corner]. It's hidden by a
 * solid block next to it (cull) when it lies on the block's edge.
 */
export function pack(q, texture, layer) {
  const f = facing(q.v);
  const axis = STEP[f].findIndex(Boolean);
  const edge = STEP[f][axis] > 0 ? 16 : 0;
  const cull = q.v.every((p) => Math.abs(p[axis] - edge) < 1e-4) ? f : -1;
  return [texture, cull, q.tint ?? -1, layer, q.flat ? 1 : f, ...q.v.flat().map((n) => round(n / 16))];
}
