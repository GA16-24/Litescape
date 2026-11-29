// Saved main-window bounds are reused only if the whole rectangle lies on one of Electron's screen.getAllDisplays().
// 1px of slack per edge, since a window snapped to an edge can be saved 1px past it.
export function fits(b, displays) {
  if (![b?.x, b?.y, b?.width, b?.height].every(Number.isInteger) || b.width <= 0 || b.height <= 0) return false;
  return displays.some(
    ({ bounds: d }) =>
      b.x >= d.x - 1 && b.y >= d.y - 1 && b.x + b.width <= d.x + d.width + 1 && b.y + b.height <= d.y + d.height + 1,
  );
}
