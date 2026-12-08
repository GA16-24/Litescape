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
 * A box, [x0, y0, z0, x1, y1, z1]. `skin` is one texture, or { d, u, n, s, w, e, side, end }, where `side` and `end` stand in
 * for faces not named and the rest aren't drawn. `look` is added to every quad: { tint, flat: not shaded by its direction }.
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

/** A flat picture between two upright edges, x0,z0 to x1,z1, seen from both sides. */
export function sheet([x0, z0, x1, z1], [y0, y1], t, uv = [0, 16 - y1, 16, 16 - y0], look = undefined) {
  const v = (a, b) => [
    [a[0], y1, a[1], a[2], uv[1]],
    [a[0], y0, a[1], a[2], uv[3]],
    [b[0], y0, b[1], b[2], uv[3]],
    [b[0], y1, b[1], b[2], uv[1]],
  ];
  const a = [x0, z0, uv[0]],
    b = [x1, z1, uv[2]];
  const back = [x0, z0, uv[2]],
    rest = [x1, z1, uv[0]];
  return [
    { t, v: v(a, b), ...look },
    { t, v: v(rest, back), ...look },
  ];
}

/** A flat picture lying at height y, seen from above and below. */
export const mat = (y, t, look, at = [0, 0, 16, 16]) =>
  box([at[0], y, at[1], at[2], y, at[3]], { u: t, d: [t, [at[0], at[3], at[2], at[1]]] }, look);

/**
 * A box in the layout of a mob's or chest's picture, w by h by d pixels: its faces unfolded from pixel (ou, ov) of a picture
 * tw by th pixels, the ends above a row of sides. Mobs' pictures have their feet up, so theirs are spun over afterwards.
 */
export function part([x, y, z], [w, h, d], [ou, ov], [t, tw, th], grow = 0) {
  const at = (u, v, uw, vh, upsideDown) => {
    const [u0, v0, u1, v1] = [(ou + u) / tw, (ov + v) / th, (ou + u + uw) / tw, (ov + v + vh) / th].map((n) => n * 16);
    return [t, upsideDown ? [u1, v1, u0, v0] : [u0, v0, u1, v1]];
  };
  const [, [u0, v0, u1, v1]] = at(d + w, 0, w, d);
  return box([x - grow, y - grow, z - grow, x + w + grow, y + h + grow, z + d + grow], {
    d: at(d, 0, w, d),
    u: [t, [u0, v1, u1, v0]],
    w: at(0, d, d, h, true),
    n: at(d, d, w, h, true),
    e: at(d + w, d, d, h, true),
    s: at(d + w + d, d, w, h, true),
  });
}

/** The same shape seen from inside, for blocks with holes in their sides. */
export const inside = (quads) => quads.map((q) => ({ ...q, v: [...q.v].reverse() }));

const each = (quads, move) => quads.map((q) => ({ ...q, v: q.v.map(([x, y, z, u, v]) => [...move(x, y, z), u, v]) }));

export const shift = (quads, dx, dy, dz) => each(quads, (x, y, z) => [x + dx, y + dy, z + dz]);

export const scale = (quads, k) => each(quads, (x, y, z) => [x * k, y * k, z * k]);

/** Turns a shape about a line through `at`, in degrees, counterclockwise seen from the axis's positive end. */
export function spin(quads, axis, degrees, at = [8, 8, 8]) {
  const a = (degrees * Math.PI) / 180;
  const [c, s] = [Math.cos(a), Math.sin(a)];
  const i = 'xyz'.indexOf(axis);
  const [j, k] = [(i + 1) % 3, (i + 2) % 3];
  return each(quads, (...p) => {
    const [pj, pk] = [p[j] - at[j], p[k] - at[k]];
    p[j] = at[j] + pj * c - pk * s;
    p[k] = at[k] + pj * s + pk * c;
    return p;
  });
}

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
/** A shape made facing north, stood up to face up. */
export const raise = (quads) => each(quads, (x, y, z) => [x, 16 - z, y]);

/** A shape made pointing up, pointed along one of the six directions. */
export const point = (quads, facing) =>
  facing === 'up' ? quads : facing === 'down' ? lay(lay(quads)) : turn(lay(quads), facing);
/** A shape made facing north, faced along one of the six directions. */
export const aim = (quads, facing) =>
  facing === 'up' ? raise(quads) : facing === 'down' ? lay(quads) : turn(quads, facing);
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
 * solid block next to it (cull) when it lies on the block's edge, within it. One looking in from there is moved in, or they'd flicker.
 */
export function pack(q, texture, layer) {
  const f = facing(q.v);
  const axis = STEP[f].findIndex(Boolean);
  const edge = STEP[f][axis] > 0 ? 16 : 0;
  const at = (n) => q.v.every((p) => Math.abs(p[axis] - n) < 1e-4);
  const v = at(16 - edge) ? q.v.map((p) => p.with(axis, p[axis] + STEP[f][axis] / 10)) : q.v;
  const within = q.v.every((p) => p.slice(0, 3).every((n) => n > -1e-4 && n < 16 + 1e-4));
  return [
    texture,
    within && at(edge) ? f : -1,
    q.tint ?? -1,
    layer,
    q.flat ? 1 : f,
    ...v.flat().map((n) => round(n / 16)),
  ];
}
