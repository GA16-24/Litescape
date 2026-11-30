// Viewer windows: the main one plus more from File > New Window. Each draws its own scene on the GPU, hence the cap.
export const VIEWERS = 4;

/** The lowest number no open viewer window has, so a closed window's number is reused. */
export function freeNumber(used) {
  let n = 1;
  while (used.has(n)) n++;
  return n;
}

/** The window title: the page's own, plus the window's number from the second one on, for the Window menu. */
export const windowTitle = (page, n) => (n > 1 ? `${page} (${n})` : page);

/** What a viewer window loads while the game serves `current`: its last view if that is on the same address. */
export const resume = (last, current) => (current && last?.startsWith(current) ? last : current);
