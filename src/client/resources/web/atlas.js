// Where each texture goes in the viewer's texture atlas.

/** Rows of textures, tallest first, in a canvas about as wide as tall: { width, height, pos: [[x, y], ...] } in tex order. */
export function shelves(tex) {
  const area = tex.reduce((a, t) => a + t.w * t.h, 0);
  const width = Math.max(16, ...tex.map((t) => t.w), 2 ** Math.ceil(Math.log2(Math.sqrt(area) || 1)));
  const order = tex.map((_, i) => i).sort((a, b) => tex[b].h - tex[a].h || a - b);
  const pos = [];
  let x = 0,
    y = 0,
    row = 0;
  for (const i of order) {
    if (x + tex[i].w > width) [x, y, row] = [0, y + row, 0];
    pos[i] = [x, y];
    x += tex[i].w;
    row = Math.max(row, tex[i].h);
  }
  return { width, height: Math.max(16, y + row), pos };
}

/**
 * Each texture's { w, h } in the atlas. The images found (the open look's, a visitor's pack's) can be finer or coarser than
 * the view's sizes: up to 4× those, and the widest shrink until the atlas is within `max`.
 */
export function slots(tex, imgs, max) {
  for (let widest = 1024; ; widest /= 2) {
    const out = tex.map((t, i) => {
      const k = t.img || !imgs[i] ? 1 : Math.min(4, imgs[i].width / t.w, widest / t.w);
      return { w: Math.max(1, Math.round(t.w * k)), h: Math.max(1, Math.round(t.h * k)) };
    });
    const at = shelves(out);
    if (widest <= 16 || Math.max(at.width, at.height) <= max) return out;
  }
}
