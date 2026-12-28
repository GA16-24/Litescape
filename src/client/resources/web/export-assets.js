export const WARN_BYTES = 10e6; // more than most chat apps and mail servers take
export const MAX_BYTES = 100e6;
export const SITE = 'https://litescapemc.pages.dev';

/** The texture ids the exported view draws: its blocks' faces and fluids, the icons of items in its containers,
 * entities and recipes, its item frames, the looks its entities, campfires and shelves hold and its banners' patterns. */
export function texturesOf(view) {
  const ids = new Set();
  for (const e of view.palette) {
    for (const q of e?.q || []) ids.add(view.tex[q[0]]?.id);
    if (e?.f) ids.add(view.tex[e.f.t]?.id);
  }
  for (const items of Object.values(view.contents || {})) for (const [, , , sprite] of items) ids.add(sprite);
  for (const sprite of Object.values(view.icons || {})) ids.add(sprite);
  for (const item of Object.values(view.recipes?.items || {})) ids.add(item.i);
  for (const quads of Object.values(view.frames || {})) for (const [sprite] of quads) ids.add(sprite);
  for (const quads of Object.values(view.looks || {})) for (const [id] of quads) ids.add(id);
  for (const list of Object.values(view.layers || {})) for (const [, id] of list) ids.add(id);
  ids.delete(undefined);
  ids.delete('');
  return [...ids];
}

/** A file name from the view's name, safe on Windows, macOS and Linux. */
export const fileName = (name, end = '.html') =>
  `${
    String(name || '')
      .replace(/[\p{Cc}<>:"/\\|?*]+/gu, ' ')
      .replace(/^[\s.]+|[\s.]+$/g, '')
      .slice(0, 80) || 'Litescape build'
  }${end}`;
