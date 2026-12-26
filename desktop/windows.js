// Viewer windows: the main one plus more from File > New Window. Each draws its own scene on the GPU, hence the cap.
export const VIEWERS = 4;

// The mod serves the viewer on the first free port in 8723-8732 (WebServer.java).
export const PORTS = Array.from({ length: 10 }, (_, i) => 8723 + i);

/** The validated loopback viewer address from a litescape://open?port=<n> URL, or null. */
export function openTarget(raw) {
  if (typeof raw !== 'string') return null;
  let url;
  try {
    url = new URL(raw);
  } catch {
    return null;
  }
  if (url.protocol !== 'litescape:' || url.hostname !== 'open' || url.port || url.username || url.password) return null;
  if (url.pathname && url.pathname !== '/') return null;
  const ports = url.searchParams.getAll('port');
  if (ports.length !== 1 || !/^\d{4}$/.test(ports[0])) return null;
  const port = Number(ports[0]);
  return PORTS.includes(port) ? `http://127.0.0.1:${port}/` : null;
}

/** The first valid litescape://open?port=<n> target in a launch's argv, or null. */
export function argOpenTarget(argv) {
  for (const arg of argv.slice(1)) {
    const target = openTarget(arg);
    if (target) return target;
  }
  return null;
}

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
