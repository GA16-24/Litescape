// A visitor's own Minecraft .jar or resource pack .zip, read in the browser and kept there. Nothing in here may send
// anything anywhere: the page promises that the file stays on the visitor's device.

type Kept = { name: string; file: File };

const TEXTURE = /^(?:[^/]+\/)?assets\/([a-z0-9_.-]+)\/textures\/([a-z0-9_./-]+)\.png$/;
const MAX_PNG = 16e6; // unpacked bytes; no texture is near this
const limited = () => {
  let left = MAX_PNG;
  return new TransformStream<Uint8Array<ArrayBuffer>, Uint8Array<ArrayBuffer>>({
    transform(chunk, out) {
      left -= chunk.byteLength;
      if (left < 0) out.error(new Error('too big'));
      else out.enqueue(chunk);
    },
  });
};

/**
 * Reads a jar's or pack's list of files: { has(id), png(id) } by sprite id. Textures are unpacked one at a time
 * when asked for, so a pack of any size takes little memory. Throws 'not-zip', or 'no-textures' when it has none a build shows.
 */
export async function readPack(file: Blob) {
  const read = async (from: number, to: number) => new DataView(await file.slice(from, to).arrayBuffer());
  const tail = await read(Math.max(0, file.size - 65557), file.size);
  let end = tail.byteLength - 22;
  while (end >= 0 && tail.getUint32(end, true) !== 0x06054b50) end--;
  if (end < 0) throw new Error('not-zip');
  const from = tail.getUint32(end + 16, true);
  const list = await read(from, from + tail.getUint32(end + 12, true));
  const text = new TextDecoder();
  const found = new Map<string, { method: number; packed: number; at: number }>(); // sprite id -> { method, packed, at }
  for (let p = 0; p + 46 <= list.byteLength && list.getUint32(p, true) === 0x02014b50; ) {
    const u16 = (o: number) => list.getUint16(p + o, true);
    const u32 = (o: number) => list.getUint32(p + o, true);
    const name = text.decode(new Uint8Array(list.buffer, p + 46, Math.min(u16(28), list.byteLength - p - 46)));
    const entry = { method: u16(10), packed: u32(20), at: u32(42) };
    const ok = entry.method === 0 || entry.method === 8;
    p += 46 + u16(28) + u16(30) + u16(32);
    const m = ok && TEXTURE.exec(name);
    if (!m) continue;
    // A painting's sprite is named without its folder.
    const id = `${m[1]}:${m[2].replace(/^painting\//, '')}`;
    // Packs zipped with the folder around them, and a pack's overlays for other game versions, come second.
    if (name.startsWith('assets/') || !found.has(id)) found.set(id, entry);
  }
  if (![...found.keys()].some((id) => /:(block|item|entity)\//.test(id))) throw new Error('no-textures');
  return {
    has: (id: string) => found.has(id),
    /** The texture as a PNG Blob; null when the file doesn't have it or it's damaged. */
    async png(id: string): Promise<Blob | null> {
      const e = found.get(id);
      if (!e) return null;
      try {
        const head = await read(e.at, e.at + 30);
        const start = e.at + 30 + head.getUint16(26, true) + head.getUint16(28, true);
        const packed = file.slice(start, start + e.packed).stream();
        const bytes = e.method ? packed.pipeThrough(new DecompressionStream('deflate-raw')) : packed;
        return new Blob([await new Response(bytes.pipeThrough(limited())).arrayBuffer()], { type: 'image/png' });
      } catch {
        return null;
      }
    },
  };
}

// The file is kept in IndexedDB, on this device and for this website only. Every call can fail: in a private window, when
// the disk is full, or when the visitor blocks storage.
const store = async <T>(mode: IDBTransactionMode, act: (s: IDBObjectStore) => IDBRequest<T>) => {
  const db = await new Promise<IDBDatabase>((done, fail) => {
    const r = indexedDB.open('litescape-textures', 1);
    r.onupgradeneeded = () => r.result.createObjectStore('file');
    r.onsuccess = () => done(r.result);
    r.onerror = () => fail(r.error);
  });
  try {
    return await new Promise<T>((done, fail) => {
      const tx = db.transaction('file', mode);
      const r = act(tx.objectStore('file'));
      tx.oncomplete = () => done(r.result);
      tx.onerror = tx.onabort = () => fail(tx.error);
    });
  } finally {
    db.close();
  }
};
export const keepFile = (file: File) =>
  store('readwrite', (s) => s.put({ name: file.name, file } satisfies Kept, 'own'));
/** { name, file } as kept, or undefined. */
export const keptFile = () => store<Kept | undefined>('readonly', (s) => s.get('own'));
export const forgetFile = () => store('readwrite', (s) => s.delete('own'));

// Store official language bytes separately from the user's texture file. Reverify on every read.
export const keepLanguage = (digest: string, bytes: ArrayBuffer) => store('readwrite', (s) => s.put(bytes, digest));
export const keptLanguage = (digest: string) => store<ArrayBuffer | undefined>('readonly', (s) => s.get(digest));
