// Both the version check and packaged dispatch must be available before enabling this in a release.
const ORIGIN = 'https://cloud.litescapemc.com';
const enabled = false;
export const original = enabled ? fetchOriginal : null;
const MAX_FILE = 5 * 1024 * 1024;

// Match the raw string. URL parsing would discard whitespace and normalize dot segments.
export function cloudTarget(raw) {
  const match = typeof raw === 'string' && /^litescape:\/\/open\/([a-z2-7]{16})\/([a-z2-7]{32})$/.exec(raw);
  return match ? { id: match[1], key: match[2] } : null;
}

export function cloudLaunch(argv) {
  const args = argv.slice(1).filter((arg) => !arg.startsWith('-'));
  return args.length === 1 ? cloudTarget(args[0]) : null;
}

// The attachment has a compressed byte limit of its own. The viewer worker also limits unpacking and block count.
async function fetchOriginal({ id, key }, closed) {
  const stop = new AbortController();
  const signal = AbortSignal.any([closed, stop.signal, AbortSignal.timeout(15_000)]);
  const options = { cache: 'no-store', redirect: 'error', credentials: 'omit', signal };
  try {
    const file = await fetch(`${ORIGIN}/${id}/file/${key}`, options);
    const length = file.headers.get('Content-Length');
    const disposition = file.headers.get('Content-Disposition');
    if (
      file.status !== 200 ||
      file.headers.get('Content-Type') !== 'application/octet-stream' ||
      !['schem', 'litematic', 'nbt'].some((ext) => disposition === `attachment; filename="${id}.${ext}"`) ||
      !/^[1-9]\d{0,6}$/.test(length) ||
      Number(length) > MAX_FILE
    )
      return null;

    const bytes = new Uint8Array(Number(length));
    let offset = 0;
    for await (const chunk of file.body) {
      if (offset + chunk.length > bytes.length) return null;
      bytes.set(chunk, offset);
      offset += chunk.length;
    }
    if (offset !== bytes.length) return null;

    // Even a byte-identical replacement invalidates the displayed key. Never retry against the stable URL.
    const check = await fetch(`${ORIGIN}/${id}/v/${key}`, { ...options, method: 'HEAD' });
    return !signal.aborted && check.status === 200 && check.headers.get('Content-Type') === 'text/html; charset=utf-8'
      ? bytes
      : null;
  } catch {
    return null;
  } finally {
    stop.abort();
  }
}
