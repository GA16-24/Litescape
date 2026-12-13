// Layers a block entity adds over parts of its block's model (a banner's patterns over its cloth), from a view's
// "layers": {"x,y,z": [[part, texture id, tint], ...]} and its palette's "parts": [[first quad, count], ...]; and the
// items a campfire or shelf shows, from "placed": {"x,y,z": [[slot, look, 1 if at the shelf's bottom], ...]}.

import { blockAt } from './sections.js';
import * as THREE from './vendor/three.module.min.js';

/** The texture ids of layers and of the entities' recorded looks that the view's tex list doesn't have yet. */
export function layerTextures(data) {
  const have = new Set(data.tex.map((t) => t.id));
  const out = new Set();
  for (const list of Object.values(data.layers || {})) for (const [, id] of list) if (!have.has(id)) out.add(id);
  for (const quads of Object.values(data.looks || {}))
    for (const [id] of Array.isArray(quads) ? quads : []) if (typeof id === 'string' && !have.has(id)) out.add(id);
  return [...out];
}

/**
 * Each layered block's extra quads (palette quad format, the layer's texture and tint) by block index. Each layer sits
 * 0.001 further out; mesher.js's 1/256-block positions round that onto one plane, where the later quad wins anyway.
 */
export function layerQuads(data) {
  const index = new Map(data.tex.map((t, k) => [t.id, k]));
  const [sx, sy, sz] = data.size;
  const out = new Map();
  for (const [key, list] of Object.entries(data.layers || {})) {
    const [x, y, z] = key.split(',').map((v, k) => v - data.origin[k]);
    if (!(x >= 0 && y >= 0 && z >= 0 && x < sx && y < sy && z < sz)) continue;
    const i = (y * sz + z) * sx + x;
    const e = data.palette[blockAt(data.sec, i)];
    const quads = [];
    list.forEach(([part, id, tint], n) => {
      const [first, count] = e?.parts?.[part] ?? [0, 0];
      if (!index.has(id) || !e?.q) return; // a layer left over on air (its block broken in Litematica) draws nothing
      for (const src of e.q.slice(first, first + count)) {
        const q = src.slice();
        q[0] = index.get(id);
        q[1] = -1;
        q[2] = tint;
        const [nx, ny, nz] = normal(q);
        for (let k = 0; k < 4; k++) {
          q[5 + k * 5] += nx * 0.001 * (n + 1);
          q[6 + k * 5] += ny * 0.001 * (n + 1);
          q[7 + k * 5] += nz * 0.001 * (n + 1);
        }
        quads.push(...q);
      }
    });
    if (quads.length) out.set(i, Float32Array.from(quads));
  }
  return out;
}

/** Where CampfireRenderer or ShelfRenderer puts slot `slot`'s item in its block, or null for other blocks. */
function placedPose(state, slot, quads, bottom) {
  const facing = ['south', 'west', 'north', 'east'].indexOf(/(?:^|,)facing=(\w+)/.exec(state?.p ?? '')?.[1]);
  const M = () => new THREE.Matrix4();
  const deg = THREE.MathUtils.degToRad;
  if (/^minecraft:(soul_)?campfire$/.test(state?.n))
    return M()
      .makeTranslation(0.5, 0.44921875, 0.5)
      .multiply(M().makeRotationY(deg(-((slot + Math.max(facing, 0)) % 4) * 90)))
      .multiply(M().makeRotationX(deg(90)))
      .multiply(M().makeTranslation(-0.3125, -0.3125, 0))
      .multiply(M().makeScale(0.375, 0.375, 0.375));
  if (!/^minecraft:\w+_shelf$/.test(state?.n)) return null;
  // Lifted by the item's height, to sit on the shelf's bottom or centred on its middle.
  const ys = quads.flatMap((q) => [q[6], q[11], q[16], q[21]]);
  const [lo, hi] = [Math.min(...ys), Math.max(...ys)];
  return M()
    .makeTranslation(0.5, 0.5, 0.5)
    .multiply(M().makeRotationY(deg(facing < 0 ? 180 : -facing * 90)))
    .multiply(M().makeTranslation((slot - 1) * 0.3125, bottom ? -0.25 : 0, -0.25))
    .multiply(M().makeScale(0.25, 0.25, 0.25))
    .multiply(M().makeTranslation(0, -lo - (bottom ? 0 : (hi - lo) / 2), 0));
}

/**
 * The items campfires and shelves show, posed by placedPose into the palette's quad format, as a Map from block index to
 * a Float32Array. A look's UVs span its texture's whole image, which `atlas.whole` maps onto each slot.
 */
export function placedQuads(data, atlas) {
  const index = new Map(data.tex.map((t, k) => [t.id, k]));
  const [sx, sy, sz] = data.size;
  const out = new Map();
  for (const [key, list] of Object.entries(data.placed || {})) {
    const [x, y, z] = key.split(',').map((v, k) => v - data.origin[k]);
    if (!(x >= 0 && y >= 0 && z >= 0 && x < sx && y < sy && z < sz) || !Array.isArray(list)) continue;
    const i = (y * sz + z) * sx + x;
    const quads = [];
    for (const [slot, look, bottom] of list) {
      const src = data.looks?.[look];
      if (!Array.isArray(src) || !src.length || !src.every((q) => index.has(q[0]))) continue;
      const pose = placedPose(data.palette[blockAt(data.sec, i)], slot, src, bottom);
      if (!pose) continue;
      for (const q of src) {
        const t = index.get(q[0]);
        const [r, w] = [atlas.rects.subarray(t * 4, t * 4 + 4), atlas.whole.subarray(t * 4, t * 4 + 4)];
        const su = (w[2] - w[0]) / (r[2] - r[0] || 1),
          sv = (w[3] - w[1]) / (r[3] - r[1] || 1);
        const v = [0, 1, 2, 3].map((k) =>
          new THREE.Vector3(q[5 + k * 5], q[6 + k * 5], q[7 + k * 5]).applyMatrix4(pose),
        );
        const n = v[1].clone().sub(v[0]).cross(v[2].clone().sub(v[0]));
        const [ax, ay, az] = [Math.abs(n.x), Math.abs(n.y), Math.abs(n.z)];
        const face = ay >= ax && ay >= az ? (n.y < 0 ? 0 : 1) : az >= ax ? (n.z < 0 ? 2 : 3) : n.x < 0 ? 4 : 5;
        const corner = (k) => [v[k].x, v[k].y, v[k].z, q[8 + k * 5] * su, q[9 + k * 5] * sv];
        // A glowing quad is drawn unshaded and, under a shader pack, at full light (the mesher's GLOW cull).
        const [cull, shade] = q[1] & 1 ? [-2, -1] : [-1, face];
        quads.push(t, cull, q[2], q[3], shade, ...[0, 1, 2, 3].flatMap(corner));
        if (q[1] & 2) quads.push(t, cull, q[2], q[3], shade < 0 ? shade : face ^ 1, ...[0, 3, 2, 1].flatMap(corner)); // its back
      }
    }
    if (quads.length) out.set(i, Float32Array.from(quads));
  }
  return out;
}

function normal(q) {
  const a = [q[10] - q[5], q[11] - q[6], q[12] - q[7]],
    b = [q[15] - q[5], q[16] - q[6], q[17] - q[7]];
  const n = [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
  const l = Math.hypot(...n) || 1;
  return n.map((v) => v / l);
}
