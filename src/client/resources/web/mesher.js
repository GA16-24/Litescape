// Web Worker: turns a block volume into vertex buffers.
// Groups: 0 = solid + cutout, 1 = translucent, 2 = ghost (blocks still missing from a build).

// Face order matches Minecraft's Direction: down, up, north (-z), south (+z), west (-x), east (+x).
const DIRS = [
  [0, -1, 0],
  [0, 1, 0],
  [0, 0, -1],
  [0, 0, 1],
  [-1, 0, 0],
  [1, 0, 0],
];
const SHADE = [0.5, 1, 0.8, 0.8, 0.6, 0.6];
// Three.js treats vertex colors as linear. Minecraft multiplies in sRGB, so convert after shading.
const linearByte = (s) => Math.min(255, s ** 2.2 * 255) | 0;
const LINEAR_SHADE = SHADE.map(linearByte);
// A quad's cull face for one that's never culled and glows, like glowing sign text (signs.js).
const GLOW = -2;
// Status codes from Volume.java: 1 ok, 2 missing, 3 wrong block, 4 wrong state, 5 not loaded, 6 wrong redstone setting.
const STATUS_TINT = { 3: [1, 0.33, 0.3], 4: [1, 0.72, 0.25], 6: [0.85, 0.35, 1], 8: [0.96, 0.45, 0.71] };

const TOO_MANY = 'More faces than this device can draw';

// Blocks are kept in 16×16×16 sections like sections.js lays them out; an exported page runs this as a classic worker,
// which can't import that, so the few lookups it needs are here. Meshes are built CHUNK blocks a side at a time.
const CHUNK = 64;
// With opts.lod, a chunk where a block takes less than this many pixels is drawn from 2×2×2 cells (coarseCells).
const LOD_PX = 3;

let V = null;
let gen = 0; // the load the requests are for
let job = 0; // the request being built; a newer one stops it between chunks
const built = new Map(); // chunk -> { sig, faces } of what was last sent for it

self.onmessage = (e) => {
  const m = e.data;
  if (m.type === 'load') {
    next = null; // a request for the last load
    V = m;
    gen = m.gen;
    built.clear();
    const [sx, sy, sz] = [m.sx, m.sy, m.sz];
    V.cx = (sx + 15) >> 4;
    V.cz = (sz + 15) >> 4;
    V.chunks = [Math.ceil(sx / CHUNK), Math.ceil(sy / CHUNK), Math.ceil(sz / CHUNK)];
    return;
  }
  if (m.type === 'order' && V) {
    V.rank = m.rank; // build step per slot (sections layout), 0xffff for blocks the game places by itself
    V.shown = null;
    built.clear();
    return;
  }
  if (m.type === 'ent' && V) {
    V.ent = m.ent; // palette index -> block.properties id, for mc_Entity
    V.shown = null;
    built.clear();
    return;
  }
  if (m.type === 'redraw') built.clear(); // the page lost its meshes with its WebGL context
  if (m.type === 'mesh' && V) {
    // Requests that came in while one was being worked out (a run of layer keys) wait, and only the newest runs.
    if (!next)
      setTimeout(() => {
        if (!next) return;
        const { seq, opts } = next;
        next = null;
        const me = gen;
        const mine = ++job;
        const result = run(seq, opts, me, mine);
        if (opts.studio)
          result.catch(() => {
            if (gen !== me || job !== mine) return;
            // Studio waits for a terminal reply even on Desktop, where there is no face limit.
            V.shown = null;
            built.clear();
            self.postMessage({ gen: me, seq, failed: true, error: true });
          });
      });
    next = m;
  }
};
let next = null;

class Buf {
  constructor(Type, n = 4096) {
    this.a = new Type(n);
    this.n = 0;
    this.Type = Type;
  }
  push(v) {
    const a = this.reserve(1);
    a[this.n - 1] = v;
  }
  // Reserve one quad per attribute so each hot write sees just one typed array class.
  reserve(n) {
    this.n += n;
    if (this.n > this.a.length) {
      const b = new this.Type(Math.max(this.n, this.a.length * 2));
      b.set(this.a);
      this.a = b;
    }
    return this.a;
  }
  done() {
    return this.a.slice(0, this.n);
  }
}

// Without a shader pack a chunk's vertices are small: positions in 1/256 of a block from its corner (app.js scales
// them back), texture coordinates as fractions of 65,535, so a face takes 72 bytes in place of 132.
const POS_SCALE = 256;

// Match Three.js on the packed positions. The center also determines the order of transparent meshes.
function boundingSphere(pos) {
  let x0 = Infinity,
    y0 = Infinity,
    z0 = Infinity;
  let x1 = -Infinity,
    y1 = -Infinity,
    z1 = -Infinity;
  for (let i = 0; i < pos.length; i += 3) {
    x0 = Math.min(x0, pos[i]);
    x1 = Math.max(x1, pos[i]);
    y0 = Math.min(y0, pos[i + 1]);
    y1 = Math.max(y1, pos[i + 1]);
    z0 = Math.min(z0, pos[i + 2]);
    z1 = Math.max(z1, pos[i + 2]);
  }
  const x = (x0 + x1) / 2,
    y = (y0 + y1) / 2,
    z = (z0 + z1) / 2;
  let radiusSq = 0;
  for (let i = 0; i < pos.length; i += 3) {
    const dx = pos[i] - x,
      dy = pos[i + 1] - y,
      dz = pos[i + 2] - z;
    radiusSq = Math.max(radiusSq, dx * dx + dy * dy + dz * dz);
  }
  return new Float64Array([x, y, z, Math.sqrt(radiusSq)]);
}

function group(iris) {
  const g = {
    pos: new Buf(iris ? Float32Array : Int16Array),
    uv: new Buf(iris ? Float32Array : Uint16Array),
    col: new Buf(Uint8Array),
    pid: iris ? null : new Buf(Uint16Array),
    idx: new Buf(Uint32Array),
    verts: 0,
  };
  // Extra vertex data shader packs read: normal, tangent, mc_midTexCoord, lightmap, mc_Entity, at_midBlock.
  if (iris)
    Object.assign(g, {
      nrm: new Buf(Int8Array),
      tan: new Buf(Int8Array),
      mid: new Buf(Float32Array),
      lm: new Buf(Uint8Array),
      ent: new Buf(Float32Array),
      mb: new Buf(Int8Array),
    });
  return g;
}

/** Builds the chunks whose blocks or neighbors changed, nearest the camera first, and sends each as it's done. */
async function run(seq, o, me, mine) {
  // A request that differs only in where the camera is (for coarse chunks) keeps what shows, which the page has.
  const { eye, px, pxAt1, status, maxFaces, studio, detail, ...shows } = o;
  const key = JSON.stringify(shows);
  if (V.shown?.key !== key) {
    const vis = visOf(o);
    V.shown = { key, vis, light: o.iris ? lightOf(vis) : null };
    const copy = vis.slice();
    const spawn = o.spawn ? spawnMarks(vis) : null;
    self.postMessage({ gen: me, seq, vis: copy, spawn, spawnTotal: o.spawn ? spawnable().length : 0 }, [
      copy.buffer,
      ...(spawn ? [spawn.buffer] : []),
    ]);
  }
  const { vis, light } = V.shown;
  // Views for finding blocks (a picked material, a filter, Order mode, build status) and single layers stay fine:
  // cells would hide or grey the few blocks they show, and a layer's cells hold 4 blocks at most.
  const finding = o.zone || o.iso >= 0 || o.filter !== 'all' || o.step >= 0 || !!status || o.y0 === o.y1;
  const coarse = (d) => !!o.lod && !o.iris && !finding && (px ?? pxAt1 / Math.max(d, 1)) < LOD_PX;
  const [nx, ny, nz] = o.iris ? [1, 1, 1] : V.chunks;
  const size = o.iris ? [V.sx, V.sy, V.sz] : [CHUNK, CHUNK, CHUNK];
  const list = [];
  for (let y = 0; y < ny; y++)
    for (let z = 0; z < nz; z++)
      for (let x = 0; x < nx; x++) {
        const at = [x * size[0], y * size[1], z * size[2]];
        const mid = at.map((v, k) => v + Math.min(size[k], [V.sx, V.sy, V.sz][k] - v) / 2);
        const off = mid.map((v, k) => v - (o.eye?.[k] ?? v));
        list.push({ c: (y * nz + z) * nx + x, at, d: Math.hypot(...off), h: Math.hypot(off[0], off[2]) });
      }
  // Nearest columns first, each from the ground up: from above, a tower's top is nearer and would float until its base came.
  list.sort((a, b) => a.h - b.h || a.at[1] - b.at[1]);
  // What a chunk shows depends on the layers from one below it to one above it, where faces meet its neighbors.
  const common = JSON.stringify([
    o.step,
    o.steps,
    o.filter,
    o.ghosts,
    o.iso,
    o.terrain,
    o.zone,
    o.statusVer,
    !!o.status,
    o.iris,
    o.separateAo,
    size,
  ]);
  if (o.iris !== V.iris) built.clear(); // the shader view is one mesh, which the page shows in place of the chunks
  V.iris = o.iris;
  let faces = 0;
  for (const b of built.values()) faces += b.faces;
  let batch = [];
  let transfer = [];
  let last = performance.now();
  const flush = (done) => {
    self.postMessage({ gen: me, seq, chunks: batch, done, iris: !!o.iris }, transfer);
    batch = [];
    transfer = [];
    last = performance.now();
  };
  for (const { c, at, d } of list) {
    // A Studio selection needs exact cells even at a distance. It never clips the rest of the build.
    const lod = coarse(d) && !detail?.min.every((v, i) => v < at[i] + size[i] && detail.max[i] >= at[i]);
    const lo = at[1] - (lod ? 2 : 1), // a coarse chunk reads one 2×2×2 cell past its edges
      hi = at[1] + size[1] + (lod ? 1 : 0);
    const sig = `${common}${Math.max(lo, Math.min(hi, o.y0))},${Math.max(lo, Math.min(hi, o.y1))}`;
    if (built.get(c)?.sig === (lod ? `${sig}lod` : sig)) continue;
    let out;
    try {
      out = chunk(o, vis, light, at, size, lod, (n) => {
        if (faces - (built.get(c)?.faces ?? 0) + n > o.maxFaces) throw new Error(TOO_MANY); // its old mesh goes
      });
    } catch (e) {
      if (o.maxFaces === Infinity) throw e;
      console.error(e); // TOO_MANY, or the browser is out of memory
      built.clear();
      return self.postMessage({ gen: me, seq, failed: true });
    }
    faces += out.faces - (built.get(c)?.faces ?? 0);
    built.set(c, { sig: lod ? `${sig}lod` : sig, faces: out.faces });
    batch.push({ c, at, groups: out.groups });
    for (const g of out.groups) for (const a of Object.values(g)) transfer.push(a.buffer);
    if (performance.now() - last > 50) {
      flush(false);
      await new Promise((r) => setTimeout(r)); // lets a newer request in
      if (job !== mine || gen !== me || (studio && next)) return;
    }
  }
  flush(true);
}

/** Per slot of the sections, 0 hidden, 1 shown solid, 2 shown as ghost. */
function visOf(o) {
  const { blocks, pal } = V;
  const st = o.status;
  const vis = new Uint8Array(blocks.data.length);
  const zone = o.zone;
  eachSection((s, x0, y0, z0, x1, y1, z1) => {
    for (let y = y0; y < y1; y++) {
      if (y < o.y0 || y > o.y1 || (zone && (y < zone.min[1] || y > zone.max[1]))) continue;
      for (let z = z0; z < z1; z++)
        for (let x = x0, k = (s << 12) | ((y & 15) << 8) | ((z & 15) << 4); x < x1; x++, k++) {
          if (zone && (x < zone.min[0] || x > zone.max[0] || z < zone.min[2] || z > zone.max[2])) continue;
          const p = blocks.data[k];
          const e = pal[p];
          if (!e || e.air) continue;
          const i = (y * V.sz + z) * V.sx + x;
          if (e.t) {
            // Captured surroundings: no build status, so they step aside while a filter or material is picked.
            if (o.terrain !== 'off' && o.iso < 0 && (!st || o.filter === 'all')) vis[k] = 1;
            continue;
          }
          if (o.step >= 0 && V.rank) {
            // Order mode: earlier steps are built, the next block is a ghost, the rest isn't there yet.
            const r = V.rank[k] === 0xffff ? -1 : V.rank[k];
            if (r < 0 ? o.step < o.steps : r > o.step) continue;
            vis[k] = r === o.step || (st?.[i] === 2 && o.ghosts) ? 2 : 1;
            continue;
          }
          if (o.iso >= 0 && e.mid !== o.iso) continue;
          let g = 1;
          if (st) {
            const s2 = st[i];
            if (o.filter === 'remaining' && (s2 === 1 || s2 === 7)) continue;
            if (o.filter === 'problems' && s2 !== 3 && s2 !== 4 && s2 !== 6 && s2 !== 8) continue;
            if (s2 === 2) g = o.ghosts ? 2 : 0;
            if (g === 0) continue;
          }
          vis[k] = g;
        }
    }
  });
  return vis;
}

/** Calls fn(slot, x0, y0, z0, x1, y1, z1) for each section that has blocks, with the part of the box it covers. */
function eachSection(fn, from = [0, 0, 0], to = [V.sx, V.sy, V.sz]) {
  for (let y = from[1]; y < to[1]; y += 16)
    for (let z = from[2]; z < to[2]; z += 16)
      for (let x = from[0]; x < to[0]; x += 16) {
        const s = V.blocks.at[((y >> 4) * V.cz + (z >> 4)) * V.cx + (x >> 4)];
        if (s >= 0) fn(s, x, y, z, Math.min(x + 16, V.sx), Math.min(y + 16, V.sy), Math.min(z + 16, V.sz));
      }
}

/** Where the block at x, y, z is in the sections' data, or -1 in a section of air. Inside the box only. */
const slotAt = (x, y, z) => {
  const s = V.blocks.at[((y >> 4) * V.cz + (z >> 4)) * V.cx + (x >> 4)];
  return s < 0 ? -1 : (s << 12) | ((y & 15) << 8) | ((z & 15) << 4) | (x & 15);
};
const blockAt = (x, y, z) => {
  const k = slotAt(x, y, z);
  return k < 0 ? 0 : V.blocks.data[k];
};
const inside = (x, y, z) => x >= 0 && y >= 0 && z >= 0 && x < V.sx && y < V.sy && z < V.sz;

/**
 * The mesh of the chunk at `at`, positions from its corner, from 2×2×2 cells when `lod`. `count(faces)` throws past
 * the page's limit.
 */
function chunk(o, vis, light, at, size, lod, count) {
  const { sx, sy, sz, pal, rects } = V;
  const blocks = V.blocks.data;
  const st = o.status;
  const iris = o.iris;
  const groups = [group(iris), group(iris), group(iris)];
  const col = [0, 0, 0];
  let faces = 0;
  const [ax, ay, az] = at;

  const emit = (G, x, y, z, q, off, r, g2, b2, pidv, e, p) => {
    // q: [tex, cull, tint, layer, shade, x,y,z,u,v ×4]
    if (++faces % 4096 === 0) count(faces);
    const t = q[off] * 4;
    const u0 = rects[t],
      v0 = rects[t + 1],
      du = rects[t + 2] - u0,
      dv = rects[t + 3] - v0;
    const base = G.verts;
    if (iris) irisQuad(G, x, y, z, q, off, r, g2, b2, u0, v0, du, dv, e, p);
    else {
      const pos = G.pos.reserve(12);
      const uv = G.uv.reserve(8);
      const color = G.col.reserve(12);
      const pid = G.pid.reserve(4);
      for (let k = 0; k < 4; k++) {
        const j = off + 5 + k * 5;
        const v = base + k;
        pos[v * 3] = Math.round((x - ax + q[j]) * POS_SCALE);
        pos[v * 3 + 1] = Math.round((y - ay + q[j + 1]) * POS_SCALE);
        pos[v * 3 + 2] = Math.round((z - az + q[j + 2]) * POS_SCALE);
        uv[v * 2] = Math.round((u0 + q[j + 3] * du) * 65535);
        uv[v * 2 + 1] = Math.round((v0 + q[j + 4] * dv) * 65535);
        color[v * 3] = r;
        color[v * 3 + 1] = g2;
        color[v * 3 + 2] = b2;
        pid[v] = pidv;
      }
    }
    const idx = G.idx.reserve(6);
    const i = G.idx.n - 6;
    idx[i] = base;
    idx[i + 1] = base + 1;
    idx[i + 2] = base + 2;
    idx[i + 3] = base;
    idx[i + 4] = base + 2;
    idx[i + 5] = base + 3;
    G.verts += 4;
  };

  const occludes = (d, x, y, z, e, p, gi) => {
    const nx = x + DIRS[d][0],
      ny = y + DIRS[d][1],
      nz = z + DIRS[d][2];
    if (!inside(nx, ny, nz)) return false;
    const nk = slotAt(nx, ny, nz);
    if (nk < 0 || vis[nk] !== gi) return false;
    const np = blocks[nk];
    const ne = pal[np];
    return !!ne && (ne.opaque || (np === p && e.selfCull));
  };

  const quadsOf = (q, x, y, z, e, p, gi, tintS) => {
    for (let off = 0; off < q.length; off += 25) {
      const cull = q[off + 1];
      if (cull >= 0 && occludes(cull, x, y, z, e, p, gi)) continue;
      const G = gi === 2 ? groups[2] : q[off + 3] === 2 ? groups[1] : groups[0];
      (iris ? irisColor : shadeColor)(q[off + 2], q[off + 4], tintS, col);
      if (e.t && o.terrain === 'faded') fade(col);
      emit(G, x, y, z, q, off, col[0], col[1], col[2], e.mid, e, p);
    }
  };

  const fluidQuad = new Float32Array(25);
  const to = [Math.min(sx, ax + size[0]), Math.min(sy, ay + size[1]), Math.min(sz, az + size[2])];
  if (lod) coarseCells();
  else
    eachSection(
      (s, x0, y0, z0, x1, y1, z1) => {
        for (let y = y0; y < y1; y++)
          for (let z = z0; z < z1; z++)
            for (let x = x0, k = (s << 12) | ((y & 15) << 8) | ((z & 15) << 4); x < x1; x++, k++) {
              const gi = vis[k];
              if (!gi) continue;
              const p = blocks[k];
              const e = pal[p];
              const i = (y * sz + z) * sx + x;
              const tintS = STATUS_TINT[st ? st[i] : 0];
              quadsOf(e.q, x, y, z, e, p, gi, tintS);
              // What its block entity adds over them (banner patterns, sherds, sign text), which is never culled.
              if (V.extra?.has(i)) quadsOf(V.extra.get(i), x, y, z, e, p, gi, tintS);
              const f = e.f;
              if (!f) continue;
              const ka = y + 1 < sy ? slotAt(x, y + 1, z) : -1;
              const above = ka >= 0 ? pal[blocks[ka]] : null;
              const h = above?.f && above.f.k === f.k && vis[ka] ? 1 : f.h;
              for (let d = 0; d < 6; d++) {
                const nx = x + DIRS[d][0],
                  ny = y + DIRS[d][1],
                  nz = z + DIRS[d][2];
                if (inside(nx, ny, nz)) {
                  const nk = slotAt(nx, ny, nz);
                  const ne = nk >= 0 ? pal[blocks[nk]] : null;
                  if (nk >= 0 && vis[nk] === gi && ne && ((ne.f && ne.f.k === f.k) || ne.opaque)) continue;
                }
                fluidFace(fluidQuad, d, h, f.t);
                const G = gi === 2 ? groups[2] : f.l === 2 ? groups[1] : groups[0];
                (iris ? irisColor : shadeColor)(f.c, d, tintS, col);
                if (e.t && o.terrain === 'faded') fade(col);
                emit(G, x, y, z, fluidQuad, 0, col[0], col[1], col[2], e.mid, e, p);
                // and its back, as the game draws fluid faces from inside the fluid too
                for (let c = 0; c < 5; c++)
                  [fluidQuad[10 + c], fluidQuad[20 + c]] = [fluidQuad[20 + c], fluidQuad[10 + c]];
                emit(G, x, y, z, fluidQuad, 0, col[0], col[1], col[2], e.mid, e, p);
              }
            }
      },
      at,
      to,
    );
  count(faces);

  /**
   * A far chunk drawn coarse: each 2×2×2 cell with at least half its blocks shown is one block twice the size, the
   * first opaque one found in it (else any), its faces against other filled opaque cells left out.
   */
  function coarseCells() {
    // Cells of the chunk and one more around it, for the faces at its edges; cell i starts at at - 2 + 2 * i.
    const n = [0, 1, 2].map((k) => (to[k] - at[k] + 1) >> 1);
    const [nx, ny, nz] = n.map((v) => v + 2);
    const cnt = new Uint8Array(nx * ny * nz);
    const rep = new Int32Array(nx * ny * nz).fill(-1);
    const from = at.map((v) => Math.max(0, v - 2));
    const end = [Math.min(sx, to[0] + 2), Math.min(sy, to[1] + 2), Math.min(sz, to[2] + 2)];
    eachSection(
      (s, x0, y0, z0, x1, y1, z1) => {
        for (let y = Math.max(y0, from[1]); y < Math.min(y1, end[1]); y++)
          for (let z = Math.max(z0, from[2]); z < Math.min(z1, end[2]); z++)
            for (let x = Math.max(x0, from[0]); x < Math.min(x1, end[0]); x++) {
              const k = (s << 12) | ((y & 15) << 8) | ((z & 15) << 4) | (x & 15);
              if (vis[k] !== 1) continue;
              const c = (((y - at[1] + 2) >> 1) * nz + ((z - at[2] + 2) >> 1)) * nx + ((x - at[0] + 2) >> 1);
              cnt[c]++;
              const p = blocks[k];
              if (rep[c] < 0 || (!pal[rep[c]].opaque && pal[p].opaque)) rep[c] = p;
            }
      },
      from.map((v) => v & ~15),
      end,
    );
    // A cell the layer cut or the box's edge passes through is drawn 1 block thick on that side, not 2.
    const lo = [0, o.y0, 0];
    const hi = [sx - 1, Math.min(sy - 1, o.y1), sz - 1];
    const wide = [nx, ny, nz].map((m, k) =>
      Array.from({ length: m }, (_, i) => {
        const start = at[k] - 2 + 2 * i;
        return Math.max(0, Math.min(start + 1, hi[k]) - Math.max(start, lo[k]) + 1);
      }),
    );
    const blocksIn = (c) => wide[0][c % nx] * wide[1][(c / (nx * nz)) | 0] * wide[2][((c / nx) | 0) % nz];
    // At least half its blocks; most chunks have no cell 1 block wide (cells outside the box are empty)
    const filled = wide.some((w) => w.includes(1))
      ? (c) => cnt[c] > 0 && cnt[c] * 2 >= blocksIn(c)
      : (c) => cnt[c] >= 4;
    if (!V.big) V.big = new Map(); // palette index and span -> its quads at that size
    const big = V.big;
    for (let j = 1; j <= n[1]; j++)
      for (let l = 1; l <= n[2]; l++)
        for (let i = 1; i <= n[0]; i++) {
          const c = (j * nz + l) * nx + i;
          if (!filled(c)) continue;
          const p = rep[c];
          const e = pal[p];
          const x = at[0] - 2 + 2 * i,
            y = Math.max(at[1] - 2 + 2 * j, lo[1]),
            z = at[2] - 2 + 2 * l;
          const ext = [wide[0][i], wide[1][j], wide[2][l]];
          const covered = (d) => {
            const nc = c + DIRS[d][0] + DIRS[d][2] * nx + DIRS[d][1] * nx * nz;
            return filled(nc) && (pal[rep[nc]].opaque || rep[nc] === p);
          };
          const key = p * 8 + (ext[0] - 1) + (ext[1] - 1) * 2 + (ext[2] - 1) * 4;
          if (!big.has(key)) {
            const q = e.q.slice();
            for (let off = 0; off < q.length; off += 25)
              for (let k = 0; k < 4; k++) for (let a = 0; a < 3; a++) q[off + 5 + k * 5 + a] *= ext[a];
            big.set(key, q);
          }
          const q = big.get(key);
          for (let off = 0; off < q.length; off += 25) {
            const cull = q[off + 1];
            if (cull >= 0 && covered(cull)) continue;
            shadeColor(q[off + 2], q[off + 4], STATUS_TINT[0], col);
            if (e.t && o.terrain === 'faded') fade(col);
            emit(q[off + 3] === 2 ? groups[1] : groups[0], x, y, z, q, off, col[0], col[1], col[2], e.mid, e, p);
          }
          const f = e.f;
          if (!f || q.length) continue;
          for (let d = 0; d < 6; d++) {
            if (covered(d)) continue;
            fluidFace(fluidQuad, d, 1, f.t);
            for (let k = 0; k < 4; k++) for (let a = 0; a < 3; a++) fluidQuad[5 + k * 5 + a] *= ext[a];
            shadeColor(f.c, d, STATUS_TINT[0], col);
            emit(f.l === 2 ? groups[1] : groups[0], x, y, z, fluidQuad, 0, col[0], col[1], col[2], e.mid, e, p);
          }
        }
  }

  return {
    faces,
    groups: groups.map((G) => {
      const out = {};
      for (const [k, b] of Object.entries(G)) if (b instanceof Buf) out[k] = b.done();
      if (!iris && G.verts) out.sphere = boundingSphere(out.pos);
      if (!iris && G.verts <= 65536) out.idx = Uint16Array.from(out.idx);
      return out;
    }),
  };

  function irisQuad(G, x, y, z, q, off, r, g2, b2, u0, v0, du, dv, e, p) {
    const P = (k, c) => q[off + 5 + k * 5 + c];
    // Normal from the first triangle; tangent along +u.
    const e1 = [P(1, 0) - P(0, 0), P(1, 1) - P(0, 1), P(1, 2) - P(0, 2)],
      e2 = [P(2, 0) - P(0, 0), P(2, 1) - P(0, 1), P(2, 2) - P(0, 2)];
    const n = norm([e1[1] * e2[2] - e1[2] * e2[1], e1[2] * e2[0] - e1[0] * e2[2], e1[0] * e2[1] - e1[1] * e2[0]]);
    const du1 = (P(1, 3) - P(0, 3)) * du,
      dv1 = (P(1, 4) - P(0, 4)) * dv,
      du2 = (P(2, 3) - P(0, 3)) * du,
      dv2 = (P(2, 4) - P(0, 4)) * dv;
    const det = du1 * dv2 - du2 * dv1 || 1;
    const t = norm([
      (e1[0] * dv2 - e2[0] * dv1) / det,
      (e1[1] * dv2 - e2[1] * dv1) / det,
      (e1[2] * dv2 - e2[2] * dv1) / det,
    ]);
    const cull = q[off + 1];
    // Light comes from the cell the face looks into (for faces on the block's edge) or the block's own cell.
    const ax = Math.abs(n[0]) > 0.7 ? 0 : Math.abs(n[1]) > 0.7 ? 1 : Math.abs(n[2]) > 0.7 ? 2 : -1;
    const step =
      ax < 0
        ? [0, 0, 0]
        : [ax === 0 ? Math.sign(n[0]) : 0, ax === 1 ? Math.sign(n[1]) : 0, ax === 2 ? Math.sign(n[2]) : 0];
    const onEdge = cull >= 0 || e.opaque;
    const cx = x + (onEdge ? step[0] : 0),
      cy = y + (onEdge ? step[1] : 0),
      cz = z + (onEdge ? step[2] : 0);
    const L = cull === GLOW ? 0xff : lightAt(cx, cy, cz); // glowing sign text is full bright, like the game's
    const pos = G.pos.reserve(12);
    const uv = G.uv.reserve(8);
    const color = G.col.reserve(16);
    const nrm = G.nrm.reserve(12);
    const tan = G.tan.reserve(16);
    const mid = G.mid.reserve(8);
    const lm = G.lm.reserve(8);
    const ent = G.ent.reserve(4);
    const mb = G.mb.reserve(16);
    for (let k = 0; k < 4; k++) {
      const px = P(k, 0),
        py = P(k, 1),
        pz = P(k, 2);
      let ao = 1;
      if (onEdge && ax >= 0) {
        // Vanilla-style corner occlusion: the two side blocks and the corner block in front of this vertex.
        const ua = (ax + 1) % 3,
          wa = (ax + 2) % 3;
        const pc = [px, py, pz];
        const su = pc[ua] > 0.5 ? 1 : -1,
          sw = pc[wa] > 0.5 ? 1 : -1;
        const c = [cx, cy, cz];
        c[ua] += su;
        const o1 = solidAt(c);
        c[wa] += sw;
        const corner = solidAt(c);
        c[ua] -= su;
        const o2 = solidAt(c);
        const o3 = o1 && o2 ? 1 : corner;
        ao = 1 - 0.2 * (o1 + o2 + o3);
      }
      const a = o.separateAo ? ao : 1;
      const m = o.separateAo ? 1 : ao;
      const j = G.verts + k;
      pos[j * 3] = x + px;
      pos[j * 3 + 1] = y + py;
      pos[j * 3 + 2] = z + pz;
      uv[j * 2] = u0 + P(k, 3) * du;
      uv[j * 2 + 1] = v0 + P(k, 4) * dv;
      color[j * 4] = r * m;
      color[j * 4 + 1] = g2 * m;
      color[j * 4 + 2] = b2 * m;
      color[j * 4 + 3] = 255 * a;
      nrm[j * 3] = n[0] * 127;
      nrm[j * 3 + 1] = n[1] * 127;
      nrm[j * 3 + 2] = n[2] * 127;
      tan[j * 4] = t[0] * 127;
      tan[j * 4 + 1] = t[1] * 127;
      tan[j * 4 + 2] = t[2] * 127;
      tan[j * 4 + 3] = 127;
      mid[j * 2] = u0 + du / 2;
      mid[j * 2 + 1] = v0 + dv / 2;
      lm[j * 2] = (L >> 4) * 16;
      lm[j * 2 + 1] = (L & 15) * 16;
      ent[j] = V.ent ? V.ent[p] : -1;
      mb[j * 4] = Math.round((0.5 - px) * 64);
      mb[j * 4 + 1] = Math.round((0.5 - py) * 64);
      mb[j * 4 + 2] = Math.round((0.5 - pz) * 64);
      mb[j * 4 + 3] = e.light || 0;
    }
  }

  function solidAt(c) {
    if (!inside(c[0], c[1], c[2])) return 0;
    const k = slotAt(c[0], c[1], c[2]);
    return k >= 0 && vis[k] && pal[blocks[k]]?.opaque ? 1 : 0;
  }

  function lightAt(cx, cy, cz) {
    if (!inside(cx, cy, cz)) return 15; // open sky outside the volume
    return light[(cy * sz + cz) * sx + cx];
  }
}

/**
 * Block light (high nibble) and sky light (low nibble) per index, flood-filled like the game does, over the blocks
 * `vis` shows (or all of them without it). A whole box of light, so only for builds up to the light limit.
 */
function lightOf(vis) {
  const { sx, sy, sz, pal } = V;
  const blocks = V.blocks.data;
  const layer = sx * sz,
    n = layer * sy;
  const solid = new Uint8Array(n);
  const roof = new Int32Array(layer); // first sky cell, updated in ascending y order
  const B = new Uint8Array(n);
  const buckets = Array.from({ length: 16 }, () => []);
  eachSection((s, x0, y0, z0, x1, y1, z1) => {
    for (let y = y0; y < y1; y++)
      for (let z = z0; z < z1; z++)
        for (let x = x0, k = (s << 12) | ((y & 15) << 8) | ((z & 15) << 4); x < x1; x++, k++) {
          const e = pal[blocks[k]];
          if (!e || e.air || (vis && vis[k] !== 1)) continue;
          const i = (y * sz + z) * sx + x;
          if (e.opaque) {
            solid[i] = 1;
            roof[z * sx + x] = y + 1;
          }
          if (e.light > 0) buckets[Math.min(15, e.light)].push(i);
        }
  });
  const opaque = (i) => solid[i] === 1;
  const L = new Uint8Array(n);
  const queue = new Int32Array(n);
  let qt = 0;
  // Only sunlit cells beside a taller column can spread light into shade.
  L.fill(15);
  for (let z = 0, c = 0; z < sz; z++)
    for (let x = 0; x < sx; x++, c++) {
      const h = roof[c];
      const top = Math.max(
        x ? roof[c - 1] : 0,
        x + 1 < sx ? roof[c + 1] : 0,
        z ? roof[c - sx] : 0,
        z + 1 < sz ? roof[c + sx] : 0,
      );
      for (let y = 0; y < h; y++) L[y * layer + c] = 0;
      for (let y = h; y < top; y++) queue[qt++] = y * layer + c;
    }
  spread(L, queue, 0, qt, opaque);
  // Block light from emitters, brightest first so each cell is reached at its final level.
  qt = 0;
  for (let lv = 15; lv > 0; lv--)
    for (const i of buckets[lv]) {
      B[i] = lv;
      queue[qt++] = i;
    }
  spread(B, queue, 0, qt, opaque);
  for (let i = 0; i < n; i++) L[i] |= B[i] << 4;
  return L;
}

function spread(L, queue, qh, qt, opaque) {
  const { sx, sy, sz } = V;
  const layer = sx * sz;
  while (qh < qt) {
    const i = queue[qh++];
    const v = L[i];
    if (v <= 1) continue;
    const xx = i % sx,
      zz = ((i / sx) | 0) % sz,
      yy = (i / layer) | 0;
    for (let d = 0; d < 6; d++) {
      const nx = xx + DIRS[d][0],
        ny = yy + DIRS[d][1],
        nz = zz + DIRS[d][2];
      if (nx < 0 || ny < 0 || nz < 0 || nx >= sx || ny >= sy || nz >= sz) continue;
      const ni = (ny * sz + nz) * sx + nx;
      if (L[ni] >= v - 1 || opaque(ni)) continue;
      L[ni] = v - 1;
      if (qt < queue.length) queue[qt++] = ni;
    }
  }
}

/** Floor blocks the view's mob (picked by the game for the dimension) could spawn on: it can stand on the block, fits
 * in the cells above, and the cell it stands in has no more block light than the mob's rule allows (0 for a zombie,
 * any for a zombified piglin). Worked out over every block, shown or not, once per load.
 * shortcut: light from blocks outside the view is missed; fine for a perimeter check. */
function spawnable() {
  if (V.spawn) return V.spawn;
  const { sx, sy, sz, pal } = V;
  const blocks = V.blocks.data;
  const { cells = 2, light = 0 } = V.spawnRule || {};
  const layer = sx * sz;
  const L = lightOf(null);
  // The game checks the two cells a mob stands in for spawn-blocking blocks; higher up only collision and liquid matter.
  const room = (x, y, z) => {
    for (let c = 1; c <= cells; c++) {
      if (y + c >= sy) break; // above the view is open air
      const e = pal[blockAt(x, y + c, z)];
      if (!(c <= 2 ? e?.spawnIn : e?.open)) return false;
    }
    return true;
  };
  const out = [];
  eachSection((s, x0, y0, z0, x1, y1, z1) => {
    for (let y = y0; y < y1; y++)
      for (let z = z0; z < z1; z++)
        for (let x = x0, k = (s << 12) | ((y & 15) << 8) | ((z & 15) << 4); x < x1; x++, k++) {
          const i = (y * sz + z) * sx + x;
          // the top layer counts too: L past the end reads undefined, which shifts to 0 (no block light)
          if (pal[blocks[k]]?.spawnOn && room(x, y, z) && L[i + layer] >> 4 <= light) out.push(i);
        }
  });
  V.spawn = Int32Array.from(out);
  return V.spawn;
}

/** Two triangles just above the top of each shown spawnable floor block. */
function spawnMarks(vis) {
  const { sx, sz } = V;
  const layer = sx * sz;
  const pos = new Buf(Float32Array);
  for (const i of spawnable()) {
    const x = i % sx,
      z = ((i / sx) | 0) % sz,
      y = (i / layer) | 0;
    if (!vis[slotAt(x, y, z)]) continue;
    for (const [a, b] of [
      [0.1, 0.1],
      [0.1, 0.9],
      [0.9, 0.9],
      [0.1, 0.1],
      [0.9, 0.9],
      [0.9, 0.1],
    ]) {
      pos.push(x + a);
      pos.push(y + 1.02);
      pos.push(z + b);
    }
  }
  return pos.done();
}

/** Mostly greys out a surroundings color so the build stands out against it. */
function fade(c) {
  const l = (c[0] + c[1] + c[2]) / 3;
  for (let k = 0; k < 3; k++) c[k] = c[k] * 0.3 + l * 0.7;
}

function norm(v) {
  const l = Math.hypot(v[0], v[1], v[2]) || 1;
  return [v[0] / l, v[1] / l, v[2] / l];
}

/** Shader packs get the block tint in sRGB with no baked directional shading, like Iris gives them. */
function irisColor(tint, _shadeDir, statusTint, out) {
  let r = 1,
    g = 1,
    b = 1;
  if (tint >= 0) {
    r = ((tint >> 16) & 255) / 255;
    g = ((tint >> 8) & 255) / 255;
    b = (tint & 255) / 255;
  }
  if (statusTint) {
    r = r * 0.45 + statusTint[0] * 0.55;
    g = g * 0.45 + statusTint[1] * 0.55;
    b = b * 0.45 + statusTint[2] * 0.55;
  }
  out[0] = r * 255;
  out[1] = g * 255;
  out[2] = b * 255;
}

function shadeColor(tint, shadeDir, statusTint, out) {
  if (tint < 0 && !statusTint) {
    const value = LINEAR_SHADE[shadeDir] ?? 255;
    out[0] = out[1] = out[2] = value;
    return;
  }
  const s = SHADE[shadeDir] ?? 1;
  let r = s,
    g = s,
    b = s;
  if (tint >= 0) {
    r *= ((tint >> 16) & 255) / 255;
    g *= ((tint >> 8) & 255) / 255;
    b *= (tint & 255) / 255;
  }
  if (statusTint) {
    r = r * 0.45 + statusTint[0] * 0.55;
    g = g * 0.45 + statusTint[1] * 0.55;
    b = b * 0.45 + statusTint[2] * 0.55;
  }
  out[0] = linearByte(r);
  out[1] = linearByte(g);
  out[2] = linearByte(b);
}

// Cube face for a fluid of height h, in the same [tex, cull, tint, layer, shade, verts...] layout.
function fluidFace(q, d, h, tex) {
  const F = [
    [0, 0, 1, 0, 0, 0, 1, 0, 0, 1, 0, 1],
    [0, h, 0, 0, h, 1, 1, h, 1, 1, h, 0],
    [1, h, 0, 1, 0, 0, 0, 0, 0, 0, h, 0],
    [0, h, 1, 0, 0, 1, 1, 0, 1, 1, h, 1],
    [0, h, 0, 0, 0, 0, 0, 0, 1, 0, h, 1],
    [1, h, 1, 1, 0, 1, 1, 0, 0, 1, h, 0],
  ][d];
  const UV = [0, 0, 0, 1, 1, 1, 1, 0];
  q[0] = tex;
  q[1] = d;
  q[2] = -1;
  q[3] = 0;
  q[4] = d;
  for (let k = 0; k < 4; k++) {
    q[5 + k * 5] = F[k * 3];
    q[6 + k * 5] = F[k * 3 + 1];
    q[7 + k * 5] = F[k * 3 + 2];
    q[8 + k * 5] = UV[k * 2];
    q[9 + k * 5] = d > 1 ? (k === 0 || k === 3 ? 1 - h : 1) : UV[k * 2 + 1];
  }
}
