// Viewer windows: the main one plus more from File > New Window. Each draws its own scene on the GPU, hence the cap.
export const VIEWERS = 4;

// The mod serves the viewer on the first free port in 8723-8732 (WebServer.java).
export const PORTS: readonly number[] = Array.from({ length: 10 }, (_, i) => 8723 + i);

type ViewerAddress = `http://127.0.0.1:${number}/`;

/** The validated loopback viewer address from a litescape://open?port=<n> URL, or null. */
export function openTarget(raw: unknown): ViewerAddress | null {
  if (typeof raw !== 'string') return null;
  let url: URL;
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
export function argOpenTarget(argv: readonly string[]): ViewerAddress | null {
  for (const arg of argv.slice(1)) {
    const target = openTarget(arg);
    if (target) return target;
  }
  return null;
}

/** The lowest number no open viewer window has, so a closed window's number is reused. */
export function freeNumber(used: ReadonlySet<number>): number {
  let n = 1;
  while (used.has(n)) n++;
  return n;
}

/** The window title: the page's own, plus the window's number from the second one on, for the Window menu. */
export const windowTitle = (page: string, n: number): string => (n > 1 ? `${page} (${n})` : page);

/** What a viewer window loads while the game serves `current`: its last view if that is on the same address. */
export const resume = (last: string | null, current: string | null): string | null =>
  current && last?.startsWith(current) ? last : current;
