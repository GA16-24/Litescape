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
