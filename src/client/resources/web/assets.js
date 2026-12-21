// Where the viewer's textures, item icons and player skins come from. A source is { texture(id), skin(uuid) }: the URL
// the page loads each from, or '' when it has none.

const SPRITE = /^[a-z0-9_.-]+:[a-z0-9_./-]+$/;

/** The game behind the page: the mod's own server, or what the game saved for the desktop app. */
const game = {
  texture: (id) => `tex/${id.replace(':', '/')}`,
  skin: (uuid) => `api/skin?uuid=${encodeURIComponent(uuid)}`,
};

/** The open look, Litescape's own textures, where no game is behind the page: files next to index.html, so any web host can serve them. */
const open = {
  // Of Litescape's own sprites, only the recorder's armor trims (Recorder.java) are files.
  texture: (id) => (/^litescape:(?!paletted\/)/.test(id) ? '' : `tex/${id.replace(':', '/')}.png`),
  skin: () => '',
};

// The demo worker serves extensionless requests with the open look as fallback. Local files still have no player skins.
const demo = { texture: (id) => (open.texture(id) ? game.texture(id) : ''), skin: open.skin };

/** A page saved with Export as web page: the textures it carries, as data: URLs. */
const exported = (tex) => ({
  texture: (id) => (Object.hasOwn(tex, id) ? tex[id] : ''),
  skin: () => '',
});

const page = globalThis.litescapeExport ? exported(globalThis.litescapeExport.tex) : null;
let source = page ?? game;
let pack = null; // a visitor's own game file (pack.js), drawn over the open look: what it lacks still comes from there
const unpacked = new Map(); // sprite id -> blob: URL of the file's texture

/** The URL of a sprite ("minecraft:block/stone", "minecraft:item/redstone"), or ''. */
export const textureUrl = (id) => (SPRITE.test(id) ? (source !== game && unpacked.get(id)) || source.texture(id) : '');

/** The URL of a player's skin, or ''. */
export const skinUrl = (uuid) => source.skin(uuid);

const images = new Map(); // id -> Promise<HTMLImageElement|null>
/** A sprite's image, or null when there is none. */
export function loadImage(id) {
  if (!images.has(id)) {
    const src = textureUrl(id);
    images.set(
      id,
      new Promise((res) => {
        if (!src) return res(null);
        const img = new Image();
        img.onload = () => res(img);
        img.onerror = () => {
          // A texture the file has but the browser can't read is one it doesn't have.
          if (!unpacked.delete(id)) return res(null);
          img.src = textureUrl(id);
        };
        img.src = src;
      }),
    );
  }
  return images.get(id);
}

/** Draws with the look the page's state asks for ('open', or the game's); true when that's another one than before. */
export function useLook(look, demoTextures = false) {
  const next = page ?? (look === 'open' ? (demoTextures ? demo : open) : game);
  if (next === source) return false;
  source = next;
  images.clear();
  return true;
}

/** Draws with a visitor's own game file, as read by pack.js, or with null without one. */
export function usePack(read) {
  for (const url of unpacked.values()) URL.revokeObjectURL(url);
  unpacked.clear();
  images.clear();
  pack = read;
}

/** Unpacks what the visitor's file has of `ids`, before a view draws them. */
export async function unpack(ids) {
  const from = pack;
  if (!from) return;
  await Promise.all(
    ids.map(async (id) => {
      const png = unpacked.has(id) ? null : await from.png(id);
      if (!png || from !== pack || unpacked.has(id)) return;
      unpacked.set(id, URL.createObjectURL(png));
      images.delete(id); // loaded from the open look, for a block the view no longer had
    }),
  );
}
