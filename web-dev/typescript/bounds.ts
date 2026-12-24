type Rectangle = Readonly<{
  // The JS caller reads window.json directly, so keep the runtime checks for missing and malformed data.
  x: number;
  y: number;
  width: number;
  height: number;
}>;

// Saved main-window bounds are reused only if the whole rectangle lies on one of Electron's screen.getAllDisplays().
// A window snapped to an edge can be saved past it: 1px on macOS, and on Windows by the native frame's invisible
// resize border (about 7px), so each edge gets some slack.
const SLACK = 16;
export function fits(b: Rectangle, displays: readonly { readonly bounds: Rectangle }[]): boolean {
  if (![b?.x, b?.y, b?.width, b?.height].every(Number.isInteger) || b.width <= 0 || b.height <= 0) return false;
  return displays.some(
    ({ bounds: d }) =>
      b.x >= d.x - SLACK &&
      b.y >= d.y - SLACK &&
      b.x + b.width <= d.x + d.width + SLACK &&
      b.y + b.height <= d.y + d.height + SLACK,
  );
}
