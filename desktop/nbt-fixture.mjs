import zlib from 'node:zlib';

/** A short tag, which Sponge uses for a schematic's width, height and length. */
class Short {
  constructor(n) {
    this.n = n;
  }
}
export const short = (n) => new Short(n);
/** A double tag, which entity positions are. */
class Double {
  constructor(n) {
    this.n = n;
  }
}
export const dbl = (...ns) => ns.map((n) => new Double(n));

/**
 * A small NBT writer: objects are compounds, arrays lists, numbers ints, bigints longs, strings strings, Buffers byte
 * arrays and BigInt64Arrays long arrays.
 */
export function nbt(root) {
  const parts = [];
  const u8 = (n) => parts.push(Buffer.from([n]));
  const s = (v) => {
    const b = Buffer.from(v);
    const n = Buffer.alloc(2);
    n.writeUInt16BE(b.length);
    parts.push(n, b);
  };
  const i32 = (n) => {
    const b = Buffer.alloc(4);
    b.writeInt32BE(n);
    parts.push(b);
  };
  const type = (v) =>
    v instanceof Short
      ? 2
      : v instanceof Double
        ? 6
        : typeof v === 'string'
          ? 8
          : typeof v === 'number'
            ? 3
            : typeof v === 'bigint'
              ? 4
              : v instanceof BigInt64Array
                ? 12
                : Buffer.isBuffer(v)
                  ? 7
                  : Array.isArray(v)
                    ? 9
                    : 10;
  const body = (v) => {
    const t = type(v);
    if (t === 8) s(v);
    else if (t === 3) i32(v);
    else if (t === 2) {
      const b = Buffer.alloc(2);
      b.writeInt16BE(v.n);
      parts.push(b);
    } else if (t === 6) {
      const b = Buffer.alloc(8);
      b.writeDoubleBE(v.n);
      parts.push(b);
    } else if (t === 4) {
      const b = Buffer.alloc(8);
      b.writeBigInt64BE(v);
      parts.push(b);
    } else if (t === 7) {
      i32(v.length);
      parts.push(v);
    } else if (t === 12) {
      i32(v.length);
      for (const x of v) {
        const b = Buffer.alloc(8);
        b.writeBigInt64BE(x);
        parts.push(b);
      }
    } else if (t === 9) {
      u8(v.length ? type(v[0]) : 0);
      i32(v.length);
      for (const x of v) body(x);
    } else {
      for (const [k, x] of v instanceof Map ? v : Object.entries(v)) {
        u8(type(x));
        s(k);
        body(x);
      }
      u8(0);
    }
  };
  u8(10);
  s('');
  body(root);
  return zlib.gzipSync(Buffer.concat(parts));
}

/** Packs values back to back like Litematica's bit array, spanning longs. */
export function pack(values, bits) {
  const longs = new BigUint64Array(Math.ceil((values.length * bits) / 64));
  values.forEach((v, i) => {
    const start = BigInt(i * bits);
    const word = Number(start >> 6n);
    const off = start & 63n;
    longs[word] |= (BigInt(v) << off) & 0xffffffffffffffffn;
    if (off + BigInt(bits) > 64n) longs[word + 1] |= BigInt(v) >> (64n - off);
  });
  return new BigInt64Array(longs.buffer);
}

export function overlap({ axis = 'z', cap = 'minecraft:stone', x = 1 } = {}) {
  const log = (axis) => ({ Name: 'minecraft:oak_log', Properties: { axis } });
  return nbt({
    Regions: {
      base: {
        Position: { x: 1, y: 0, z: 0 },
        Size: { x: -2, y: 1, z: 1 },
        BlockStatePalette: [log('x'), log(axis)],
        BlockStates: pack([0, 1], 2),
      },
      cap: {
        Position: { x, y: 0, z: 0 },
        Size: { x: 1, y: 1, z: 1 },
        BlockStatePalette: [cap === 'minecraft:oak_log' ? log('x') : { Name: cap }],
        BlockStates: pack([0], 2),
      },
    },
  });
}
