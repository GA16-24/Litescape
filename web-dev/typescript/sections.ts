// A build's blocks in 16×16×16 sections, so the air in and around a big build takes no memory. A position keeps its
// index (y * sz + z) * sx + x everywhere; `at` holds each section's slot in `data`, -1 for a section that's all air.
// The readers, the desktop app, the viewer and its workers share this, so it uses nothing of Node's or the DOM's.

type Size = readonly [number, number, number];
type Volume = { size: Size; at: Int32Array; data: Uint16Array; used: number };
type Builder = Volume & { max: number };

/** Sections of 16 blocks a side, for a box of `size`. */
export const grid = (size: Size) => size.map((v) => Math.ceil(v / 16));

/** What set() throws past a box's `max` sections: the memory the device has for blocks. */
export const TOO_BIG = 'This build has more blocks than this device can show';

/** An empty box: every section air until set() puts a block in it, up to `max` sections. */
export function sections(size: Size, max = Infinity): Builder {
  const [cx, cy, cz] = grid(size);
  // 2^20 holds any box up to 2^24 blocks, however thin, and 1,024³; past it a box of nothing costs a big index.
  if (cx * cy * cz > 2 ** 20) throw new Error(TOO_BIG);
  return { size, at: new Int32Array(cx * cy * cz).fill(-1), data: new Uint16Array(0), used: 0, max };
}

/** The section number of the block at x, y, z. */
const sectionOf = (b: Volume, x: number, y: number, z: number) =>
  ((y >> 4) * ((b.size[2] + 15) >> 4) + (z >> 4)) * ((b.size[0] + 15) >> 4) + (x >> 4);

/** Where the block at x, y, z is in `data` (and in any array laid out like it), or -1 when its section is all air. */
export function slotXYZ(b: Volume, x: number, y: number, z: number) {
  const s = b.at[sectionOf(b, x, y, z)];
  return s < 0 ? -1 : (s << 12) | ((y & 15) << 8) | ((z & 15) << 4) | (x & 15);
}

/** The same for the block at index i. */
export function slot(b: Volume, i: number) {
  const [sx, , sz] = b.size;
  const x = i % sx;
  const r = (i - x) / sx;
  const z = r % sz;
  return slotXYZ(b, x, (r - z) / sz, z);
}

/** The palette index of the block at index i. */
export const blockAt = (b: Volume, i: number) => {
  const k = slot(b, i);
  return k < 0 ? 0 : b.data[k];
};

/** The same at x, y, z, which must be inside the box. */
export const blockXYZ = (b: Volume, x: number, y: number, z: number) => {
  const k = slotXYZ(b, x, y, z);
  return k < 0 ? 0 : b.data[k];
};

/** Puts block p at x, y, z, making room for its section if it was all air. Air in an air section adds none. */
export function set(b: Builder, x: number, y: number, z: number, p: number) {
  const c = sectionOf(b, x, y, z);
  let s = b.at[c];
  if (s < 0) {
    if (!p) return;
    if (b.used >= b.max) throw new Error(TOO_BIG);
    if (b.used * 4096 === b.data.length) {
      const more = new Uint16Array(Math.min(Math.max(4096 * 8, b.data.length * 2), b.max * 4096));
      more.set(b.data);
      b.data = more;
    }
    s = b.at[c] = b.used++;
  }
  b.data[(s << 12) | ((y & 15) << 8) | ((z & 15) << 4) | (x & 15)] = p;
}

/** The box as sent between threads: a copy of its data cut to the sections in use, so the spare room isn't sent. */
export const packed = (b: Volume) => ({ size: b.size, at: b.at, data: b.data.slice(0, b.used * 4096), used: b.used });

/** Sections sent as bytes, the box's `at` and then the data of the sections in use (the desktop app's /api/view/sections). */
export function fromBytes(size: Size, buf: ArrayBuffer): Volume {
  const n = grid(size).reduce((a, v) => a * v, 1);
  const at = new Int32Array(buf, 0, n);
  const data = new Uint16Array(buf, n * 4);
  const used = data.length / 4096;
  if (!Number.isInteger(used) || at.some((s) => s < -1 || s >= used)) throw new RangeError('Invalid section data');
  return { size, at, data, used };
}

/** The mod and exported pages send one 16-bit word for every position, including air. */
export function fromDenseBytes(size: Size, buf: ArrayBuffer): Volume {
  if (
    !Array.isArray(size) ||
    size.length !== 3 ||
    !size.every((n) => Number.isInteger(n) && n > 0) ||
    buf.byteLength !== 2 * size[0] * size[1] * size[2]
  )
    throw new RangeError('Invalid block data');
  return fromDense(size, new Uint16Array(buf));
}

/** Sections from a whole box of blocks. */
export function fromDense(size: Size, blocks: readonly number[] | Uint16Array): Volume {
  const b = sections(size);
  const [sx, sy, sz] = size;
  for (let y = 0, i = 0; y < sy; y++)
    for (let z = 0; z < sz; z++) for (let x = 0; x < sx; x++, i++) if (blocks[i]) set(b, x, y, z, blocks[i]);
  return packed(b);
}

/** The whole box of blocks, one per position, for what takes one: an exported page, the farm test's server. */
export function toDense(b: Volume) {
  const [sx, sy, sz] = b.size;
  const out = new Uint16Array(sx * sy * sz);
  eachBlock(b, (i, p) => {
    out[i] = p;
  });
  return out;
}

/**
 * Calls fn(i, p, slot, x, y, z) for every block that isn't air (palette index 0), section by section. The order is by
 * section, not by index.
 */
export function eachBlock(
  b: Volume,
  fn: (i: number, p: number, slot: number, x: number, y: number, z: number) => void,
) {
  const [sx, sy, sz] = b.size;
  const [cx, cy, cz] = grid(b.size);
  for (let gy = 0, c = 0; gy < cy; gy++)
    for (let gz = 0; gz < cz; gz++)
      for (let gx = 0; gx < cx; gx++, c++) {
        const s = b.at[c];
        if (s < 0) continue;
        const x0 = gx << 4,
          y0 = gy << 4,
          z0 = gz << 4;
        const x1 = Math.min(16, sx - x0),
          y1 = Math.min(16, sy - y0),
          z1 = Math.min(16, sz - z0);
        for (let ly = 0; ly < y1; ly++)
          for (let lz = 0; lz < z1; lz++) {
            const k = (s << 12) | (ly << 8) | (lz << 4);
            const row = ((y0 + ly) * sz + z0 + lz) * sx + x0;
            for (let lx = 0; lx < x1; lx++) {
              const p = b.data[k | lx];
              if (p) fn(row + lx, p, k | lx, x0 + lx, y0 + ly, z0 + lz);
            }
          }
      }
}

/** The highest y holding a block `shows`, or -1 when none does. Sections that are all air are skipped. */
export function topY(b: Volume, shows = (p: number) => p !== 0) {
  const [cx, cy, cz] = grid(b.size);
  for (let gy = cy - 1; gy >= 0; gy--)
    for (let ly = Math.min(15, b.size[1] - 1 - (gy << 4)); ly >= 0; ly--)
      for (let c = gy * cz * cx; c < (gy + 1) * cz * cx; c++) {
        const s = b.at[c];
        if (s < 0) continue;
        for (let k = (s << 12) | (ly << 8), end = k + 256; k < end; k++)
          if (b.data[k] && shows(b.data[k])) return (gy << 4) + ly;
      }
  return -1;
}

/** How many blocks of each palette index the box holds, air left at 0. */
export function counts(b: Volume, paletteLength: number) {
  const n = new Float64Array(paletteLength);
  eachBlock(b, (_i, p) => {
    n[p]++;
  });
  return n;
}
