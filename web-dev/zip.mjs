// Small PNGs and zips for the tests, so none of them needs a game file.
import { crc32, deflateRawSync, deflateSync } from 'node:zlib';

/** A w×h PNG in one [r, g, b] color, its top left quarter in another. */
export function png(w, h, rgb, corner = rgb) {
  const chunk = (type, data) => {
    const body = Buffer.concat([Buffer.from(type), data]);
    const out = Buffer.alloc(body.length + 8);
    out.writeUInt32BE(data.length);
    body.copy(out, 4);
    out.writeUInt32BE(crc32(body), body.length + 4);
    return out;
  };
  const head = Buffer.from([0, 0, 0, 0, 0, 0, 0, 0, 8, 2, 0, 0, 0]); // 8 bits, RGB
  head.writeUInt32BE(w);
  head.writeUInt32BE(h, 4);
  const row = (y) =>
    Buffer.from([0, ...Array.from({ length: w }, (_, x) => (x < w / 2 && y < h / 2 ? corner : rgb)).flat()]);
  return Buffer.concat([
    Buffer.from('\x89PNG\r\n\x1a\n', 'latin1'),
    chunk('IHDR', head),
    chunk('IDAT', deflateSync(Buffer.concat(Array.from({ length: h }, (_, y) => row(y))))),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}

/** A zip of { name: bytes }; names in `stored` aren't compressed. */
export function zip(files, stored = []) {
  const parts = [];
  const list = [];
  let at = 0;
  for (const [name, data] of Object.entries(files)) {
    const method = stored.includes(name) ? 0 : 8;
    const packed = method ? deflateRawSync(data) : data;
    const head = Buffer.alloc(26);
    head.writeUInt16LE(20);
    head.writeUInt16LE(method, 4);
    head.writeUInt32LE(crc32(data), 10);
    head.writeUInt32LE(packed.length, 14);
    head.writeUInt32LE(data.length, 18);
    head.writeUInt16LE(Buffer.byteLength(name), 22);
    const local = Buffer.concat([Buffer.from('PK\x03\x04'), head, Buffer.from(name), packed]);
    const tail = Buffer.alloc(14);
    tail.writeUInt32LE(at, 10);
    list.push(Buffer.from('PK\x01\x02'), Buffer.from([20, 0]), head, tail, Buffer.from(name));
    parts.push(local);
    at += local.length;
  }
  const cd = Buffer.concat(list);
  const end = Buffer.alloc(22);
  end.write('PK\x05\x06', 'latin1');
  end.writeUInt32LE(cd.length, 12);
  end.writeUInt32LE(at, 16);
  return Buffer.concat([...parts, cd, end]);
}
