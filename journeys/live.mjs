import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import { once } from 'node:events';
import { mkdirSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { join } from 'node:path';

export async function receiver(world) {
  const key = randomBytes(32).toString('hex');
  const events = [];
  const spent = new Set();
  const service = createServer(async (req, res) => {
    if (req.headers.authorization !== `Bearer ${key}`) return res.writeHead(403).end();
    let body = '';
    for await (const chunk of req) body += chunk;
    const event = { path: req.url, method: req.method, body: body && JSON.parse(body) };
    events.push(event);
    if (service.offline) return res.writeHead(503).end();
    if (req.method === 'PUT') {
      if (service.waitForCreate) await service.waitForCreate;
      if (spent.has(event.path) || service.active) return res.writeHead(409).end();
      service.active = event.path;
    } else if (req.method === 'DELETE') {
      spent.add(event.path);
      if (service.active === event.path) service.active = undefined;
    } else if (event.path !== service.active) return res.writeHead(404).end();
    res.writeHead(req.method === 'PUT' ? 201 : 200).end();
  });
  service.listen(0, '127.0.0.1');
  await once(service, 'listening');
  const dir = join(world, 'config');
  mkdirSync(dir);
  writeFileSync(join(dir, 'litweb-live.key'), key);
  writeFileSync(
    join(dir, 'litweb-server.properties'),
    `live-publishing=true\nlive-origin=http://127.0.0.1:${service.address().port}\n`,
  );
  return { service, events };
}

export function checkPlan(event, title) {
  assert.match(event.path, /^\/api\/live\/[a-z2-7]{16}$/);
  assert.equal(event.method, 'PUT');
  assert.deepEqual(Object.keys(event.body).sort(), [
    'blocks',
    'name',
    'observedAt',
    'palette',
    'size',
    'status',
    'version',
  ]);
  assert.equal(event.body.name, title);
  assert.equal(event.body.version, 1);
  assert.deepEqual(event.body.size, [4, 1, 1]);
  assert.deepEqual(event.body.palette, ['minecraft:air', 'minecraft:stone', 'minecraft:oak_planks']);
  assert.deepEqual([...Buffer.from(event.body.blocks, 'base64')], [1, 0, 1, 0, 2, 0, 2, 0]);
  assert.deepEqual([...Buffer.from(event.body.status, 'base64')], [1, 2, 2, 2]);
}
