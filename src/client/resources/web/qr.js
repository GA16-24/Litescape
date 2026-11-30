// QR codes for the phone pairing link in Settings: byte mode, error correction level M, versions 1 to 10 (up to 213
// bytes). Written from ISO/IEC 18004 so the viewer needs no dependency and draws the code without the internet.

const EC = [10, 16, 26, 18, 24, 16, 18, 22, 22, 26]; // error correction codewords per block at level M, by version
const BLOCKS = [1, 1, 1, 2, 2, 4, 4, 4, 5, 5];

/** The code for text as rows of booleans (true is dark), or null when it doesn't fit. mask: 0-7 to force one (tests). */
export function qr(text, mask) {
  const data = new TextEncoder().encode(text);
  for (let ver = 1; ver <= 10; ver++) {
    const total = codewords(ver);
    const cap = total - EC[ver - 1] * BLOCKS[ver - 1];
    const countBits = ver < 10 ? 8 : 16;
    if (4 + countBits + data.length * 8 > cap * 8) continue;
    const bits = [];
    const put = (v, n) => {
      for (let i = n - 1; i >= 0; i--) bits.push((v >>> i) & 1);
    };
    put(4, 4); // byte mode
    put(data.length, countBits);
    for (const b of data) put(b, 8);
    put(0, Math.min(4, cap * 8 - bits.length));
    put(0, (8 - (bits.length % 8)) % 8);
    const words = [];
    for (let i = 0; i < bits.length; i += 8) words.push(parseInt(bits.slice(i, i + 8).join(''), 2));
    for (let pad = 0xec; words.length < cap; pad ^= 0xec ^ 0x11) words.push(pad);
    return draw(ver, interleave(words, ver, total), mask);
  }
  return null;
}

/** All codewords a version holds: its modules minus the function patterns, over 8. */
function codewords(ver) {
  let n = (16 * ver + 128) * ver + 64;
  if (ver >= 2) {
    const a = Math.floor(ver / 7) + 2;
    n -= (25 * a - 10) * a - 55;
    if (ver >= 7) n -= 36;
  }
  return n >> 3;
}

/** Centers of the alignment patterns along one axis. */
function align(ver) {
  if (ver === 1) return [];
  const a = Math.floor(ver / 7) + 2;
  const step = Math.ceil((ver * 4 + 4) / (a * 2 - 2)) * 2;
  const out = [6];
  for (let pos = ver * 4 + 10; out.length < a; pos -= step) out.splice(1, 0, pos);
  return out;
}

// Reed-Solomon over GF(256) with the polynomial 0x11d.
function mul(x, y) {
  let z = 0;
  for (let i = 7; i >= 0; i--) {
    z = (z << 1) ^ ((z >>> 7) * 0x11d);
    z ^= ((y >>> i) & 1) * x;
  }
  return z;
}
function divisor(degree) {
  const r = new Array(degree).fill(0);
  r[degree - 1] = 1;
  let root = 1;
  for (let i = 0; i < degree; i++) {
    for (let j = 0; j < degree; j++) {
      r[j] = mul(r[j], root);
      if (j + 1 < degree) r[j] ^= r[j + 1];
    }
    root = mul(root, 2);
  }
  return r;
}
function remainder(data, div) {
  const r = new Array(div.length).fill(0);
  for (const b of data) {
    const f = b ^ r.shift();
    r.push(0);
    div.forEach((c, i) => {
      r[i] ^= mul(c, f);
    });
  }
  return r;
}

/** Splits the data into blocks, adds each block's error correction and interleaves them. */
function interleave(words, ver, total) {
  const ec = EC[ver - 1];
  const nb = BLOCKS[ver - 1];
  const short = nb - (total % nb);
  const shortLen = Math.floor(total / nb);
  const div = divisor(ec);
  const blocks = [];
  for (let i = 0, k = 0; i < nb; i++) {
    const len = shortLen - ec + (i < short ? 0 : 1);
    const dat = words.slice(k, k + len);
    k += len;
    const check = remainder(dat, div);
    if (i < short) dat.push(0); // a gap so every block lines up; skipped below
    blocks.push(dat.concat(check));
  }
  const out = [];
  for (let i = 0; i < blocks[0].length; i++)
    blocks.forEach((b, j) => {
      if (i !== shortLen - ec || j >= short) out.push(b[i]);
    });
  return out;
}

const MASKS = [
  (x, y) => (x + y) % 2 === 0,
  (_, y) => y % 2 === 0,
  (x) => x % 3 === 0,
  (x, y) => (x + y) % 3 === 0,
  (x, y) => (Math.floor(x / 3) + Math.floor(y / 2)) % 2 === 0,
  (x, y) => ((x * y) % 2) + ((x * y) % 3) === 0,
  (x, y) => (((x * y) % 2) + ((x * y) % 3)) % 2 === 0,
  (x, y) => (((x + y) % 2) + ((x * y) % 3)) % 2 === 0,
];

function draw(ver, data, forced) {
  const n = ver * 4 + 17;
  const m = Array.from({ length: n }, () => new Array(n).fill(false));
  const fixed = Array.from({ length: n }, () => new Array(n).fill(false));
  const set = (x, y, dark) => {
    m[y][x] = dark;
    fixed[y][x] = true;
  };
  for (let i = 0; i < n; i++) {
    set(6, i, i % 2 === 0);
    set(i, 6, i % 2 === 0);
  }
  for (const [cx, cy] of [
    [3, 3],
    [n - 4, 3],
    [3, n - 4],
  ])
    for (let dy = -4; dy <= 4; dy++)
      for (let dx = -4; dx <= 4; dx++) {
        const x = cx + dx;
        const y = cy + dy;
        const d = Math.max(Math.abs(dx), Math.abs(dy));
        if (x >= 0 && x < n && y >= 0 && y < n) set(x, y, d !== 2 && d !== 4);
      }
  const al = align(ver);
  for (const ax of al)
    for (const ay of al) {
      if ((ax === 6 && ay === 6) || (ax === 6 && ay === n - 7) || (ax === n - 7 && ay === 6)) continue;
      for (let dy = -2; dy <= 2; dy++)
        for (let dx = -2; dx <= 2; dx++) set(ax + dx, ay + dy, Math.max(Math.abs(dx), Math.abs(dy)) !== 1);
    }
  format(set, n, 0); // reserves the format areas; the real bits go in once the mask is chosen
  if (ver >= 7) {
    let rem = ver;
    for (let i = 0; i < 12; i++) rem = (rem << 1) ^ ((rem >>> 11) * 0x1f25);
    const bits = (ver << 12) | rem;
    for (let i = 0; i < 18; i++) {
      const dark = ((bits >>> i) & 1) === 1;
      const a = n - 11 + (i % 3);
      const b = Math.floor(i / 3);
      set(a, b, dark);
      set(b, a, dark);
    }
  }
  // Data runs up and down two-module columns from the right, skipping the vertical timing line.
  let i = 0;
  for (let right = n - 1; right >= 1; right -= 2) {
    if (right === 6) right = 5;
    for (let v = 0; v < n; v++)
      for (let j = 0; j < 2; j++) {
        const x = right - j;
        const y = ((right + 1) & 2) === 0 ? n - 1 - v : v;
        if (!fixed[y][x] && i < data.length * 8) {
          m[y][x] = ((data[i >>> 3] >>> (7 - (i & 7))) & 1) === 1;
          i++;
        }
      }
  }
  let best = null;
  for (let k = 0; k < 8; k++) {
    if (forced !== undefined && k !== forced) continue;
    const t = m.map((row, y) => row.map((dark, x) => (fixed[y][x] ? dark : dark !== MASKS[k](x, y))));
    format(
      (x, y, dark) => {
        t[y][x] = dark;
      },
      n,
      k,
    );
    const p = penalty(t);
    if (!best || p < best.p) best = { t, p };
  }
  return best.t;
}

/** Level M and the mask, with their check bits, in both copies; plus the dark module. */
function format(set, n, mask) {
  const data = mask; // level M is 00
  let rem = data;
  for (let i = 0; i < 10; i++) rem = (rem << 1) ^ ((rem >>> 9) * 0x537);
  const bits = ((data << 10) | rem) ^ 0x5412;
  const bit = (i) => ((bits >>> i) & 1) === 1;
  for (let i = 0; i <= 5; i++) set(8, i, bit(i));
  set(8, 7, bit(6));
  set(8, 8, bit(7));
  set(7, 8, bit(8));
  for (let i = 9; i < 15; i++) set(14 - i, 8, bit(i));
  for (let i = 0; i < 8; i++) set(n - 1 - i, 8, bit(i));
  for (let i = 8; i < 15; i++) set(8, n - 15 + i, bit(i));
  set(8, n - 8, true);
}

/** The standard's penalty score; the mask with the lowest one scans best. */
function penalty(t) {
  const n = t.length;
  let p = 0;
  let dark = 0;
  const lines = [];
  for (let a = 0; a < n; a++) {
    lines.push(t[a]);
    lines.push(t.map((row) => row[a]));
  }
  for (const line of lines) {
    for (let i = 0, run = 1; i < n; i++, run++) {
      if (i + 1 < n && line[i + 1] === line[i]) continue;
      if (run >= 5) p += run - 2;
      run = 0;
    }
    // Finder-like 1:1:3:1:1 with four light modules on one side.
    const s = line.map((d) => (d ? '1' : '0')).join('');
    for (const pat of ['10111010000', '00001011101'])
      for (let i = s.indexOf(pat); i >= 0; i = s.indexOf(pat, i + 1)) p += 40;
  }
  for (let y = 0; y < n; y++)
    for (let x = 0; x < n; x++) {
      if (t[y][x]) dark++;
      if (x + 1 < n && y + 1 < n && t[y][x] === t[y][x + 1] && t[y][x] === t[y + 1][x] && t[y][x] === t[y + 1][x + 1])
        p += 3;
    }
  return p + (Math.ceil(Math.abs(dark * 20 - n * n * 10) / (n * n)) - 1) * 10;
}
