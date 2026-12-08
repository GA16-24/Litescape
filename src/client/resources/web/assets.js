// Where the viewer's textures, item icons and player skins come from. A source is { texture(id), skin(uuid) }: the URL
// the page loads each from, or '' when it has none.

const SPRITE = /^[a-z0-9_.-]+:[a-z0-9_./-]+$/;

/** The game behind the page: the mod's own server, or what the game saved for the desktop app. */
const game = {
  texture: (id) => `tex/${id.replace(':', '/')}`,
  skin: (uuid) => `api/skin?uuid=${encodeURIComponent(uuid)}`,
};

/** A page saved with Export as web page: the textures it carries, as data: URLs. */
const exported = (tex) => ({
  texture: (id) => (Object.hasOwn(tex, id) ? tex[id] : ''),
  skin: () => '',
});

const source = globalThis.litescapeExport ? exported(globalThis.litescapeExport.tex) : game;

/** The URL of a sprite ("minecraft:block/stone", "minecraft:item/redstone"), or ''. */
export const textureUrl = (id) => (SPRITE.test(id) ? source.texture(id) : '');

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
        img.onerror = () => res(null);
        img.src = src;
      }),
    );
  }
  return images.get(id);
}
