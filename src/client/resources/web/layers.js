// Layers a block entity adds over parts of its block's model (a banner's patterns over its cloth), from a view's
// "layers": {"x,y,z": [[part, texture id, tint], ...]} and its palette's "parts": [[first quad, count], ...].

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
 * Each layered block's extra quads, in the palette's quad format with the layer's texture and tint, as a Map from block
 * index to a Float32Array. Each layer sits a little further out than the one below it, so none of them z-fight.
 */
export function layerQuads(data) {
  const index = new Map(data.tex.map((t, k) => [t.id, k]));
  const [sx, sy, sz] = data.size;
  const out = new Map();
  for (const [key, list] of Object.entries(data.layers || {})) {
    const [x, y, z] = key.split(',').map((v, k) => v - data.origin[k]);
    if (!(x >= 0 && y >= 0 && z >= 0 && x < sx && y < sy && z < sz)) continue;
    const i = (y * sz + z) * sx + x;
    const e = data.palette[data.blocks16[i]];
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

function normal(q) {
  const a = [q[10] - q[5], q[11] - q[6], q[12] - q[7]],
    b = [q[15] - q[5], q[16] - q[6], q[17] - q[7]];
  const n = [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
  const l = Math.hypot(...n) || 1;
  return n.map((v) => v / l);
}
