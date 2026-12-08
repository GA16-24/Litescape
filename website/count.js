const perAddress = new Map(); // this hour's counts by address, only ever in this Worker's memory
let hour = 0;

/** POST /api/links/opened and /api/links/wanted: adds one to that total for the /links page. Stores only the totals. */
export async function count(req, env) {
  const url = new URL(req.url);
  const name = url.pathname.slice('/api/links/'.length);
  if (req.method !== 'POST' || req.headers.get('Origin') !== url.origin || !['opened', 'wanted'].includes(name))
    return new Response(null, { status: 404 });
  const now = Math.floor(Date.now() / 3600e3);
  if (now !== hour) perAddress.clear();
  hour = now;
  const key = `${name} ${req.headers.get('CF-Connecting-IP')}`;
  const n = (perAddress.get(key) || 0) + 1;
  perAddress.set(key, n);
  // Five, since a school or a household shares one address.
  if (n <= 5) await env.LINKS.prepare('UPDATE counts SET n = n + 1 WHERE name = ?').bind(name).run();
  return new Response(null, { status: 204 });
}
