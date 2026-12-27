// Share the zone outline's unit geometry and theme material, but never its visibility or layer filter.
export function studioBounds(template, redraw) {
  const line = template.clone();
  line.visible = false;
  let box = null;
  return {
    line,
    get box() {
      return box;
    },
    set(scope) {
      const next = scope?.kind === 'box' ? scope : null;
      if (next === box || (box && next && box.min.every((v, i) => v === next.min[i] && box.max[i] === next.max[i])))
        return;
      const toggled = !!next !== !!box;
      box = next;
      line.visible = !!box;
      if (box) {
        const { min, max } = box;
        line.position.set(...min.map((v, i) => (v + max[i] + 1) / 2));
        line.scale.set(...min.map((v, i) => max[i] - v + 1));
      }
      redraw(toggled);
    },
  };
}
