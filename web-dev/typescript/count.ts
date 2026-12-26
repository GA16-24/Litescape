type Result = { meta: { changes: number | bigint } };
type Counts = {
  prepare(sql: string): { bind(first: string, second: string): { run(): Result | Promise<Result> } };
};

const perAddress = new Map<string, number>(); // this hour's counts by address, only ever in this Worker's memory
let hour = 0;

function monday(time: number): string {
  const date = new Date(time);
  date.setUTCDate(date.getUTCDate() - ((date.getUTCDay() + 6) % 7));
  return date.toISOString().slice(0, 10);
}

export async function count(req: Request, env: { LINKS: Counts }): Promise<Response> {
  const url = new URL(req.url);
  const match = /^\/api\/links\/(opened|wanted)\/(export|door|other)(?:\/(\d{4}-\d{2}-\d{2}))?$/.exec(url.pathname);
  if (req.method !== 'POST' || req.headers.get('Origin') !== url.origin || !match)
    return new Response(null, { status: 404 });
  const [, name, source, week] = match;
  const now = Date.now();
  const current = monday(now);
  // A page opened on Sunday can still send its vote on Monday.
  if (name === 'opened' ? week : week !== current && week !== monday(now - 7 * 86400e3))
    return new Response(null, { status: 404 });

  const thisHour = Math.floor(now / 3600e3);
  if (thisHour !== hour) perAddress.clear();
  hour = thisHour;
  const key = `${name} ${req.headers.get('CF-Connecting-IP')}`;
  const n = (perAddress.get(key) || 0) + 1;
  perAddress.set(key, n);
  // Five, since a school or a household shares one address.
  if (n > 5) return new Response(null, { status: 429 });

  const loads = `${week ?? current}/${source}`;
  const votes = `${loads}/votes`;
  if (name === 'opened') {
    await env.LINKS.prepare(
      'INSERT INTO counts (name, n) VALUES (?, 1), (?, 0) ON CONFLICT(name) DO UPDATE SET n = n + excluded.n',
    )
      .bind(loads, votes)
      .run();
    return new Response(current);
  }
  const result = await env.LINKS.prepare(
    'UPDATE counts SET n = n + 1 WHERE name = ? AND n < (SELECT n FROM counts WHERE name = ?)',
  )
    .bind(votes, loads)
    .run();
  return new Response(null, { status: result.meta.changes ? 204 : 409 });
}
