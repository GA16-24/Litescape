// From the repository root, run the prepareMultiplayer task first. See journeys/README.md.
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';

import { checkPlan, receiver } from './live.mjs';

const setup = JSON.parse(readFileSync('versions/26.3/build/multiplayer.json'));
// The dedicated server derives these UUIDs from OfflinePlayer:<name>.
const owner = { name: 'RiverOwner', uuid: 'adb9ec66-577b-31b7-a6af-8354f376f9b6' };
const builder = { name: 'RiverBuilder', uuid: '70648097-5c9b-3f76-98d2-6cec5c348cd7' };
const players = [owner, builder];
const origins = Array.from({ length: 10 }, (_, i) => `http://127.0.0.1:${8723 + i}`);
const root = mkdtempSync(join(tmpdir(), 'litescape-pair-'));
const server = { name: 'server' };
const children = new Set();
let live;

async function playerCommand(who, line, reply, command = `litescape live ${line}`.trimEnd()) {
  // Command spam accounting continues while an operator is exempt from kicks.
  if (who.nextCommand > Date.now()) await delay(who.nextCommand - Date.now());
  if (!command.endsWith('?')) who.nextCommand = Date.now() + 1100;
  who.log = '';
  const file = join(root, who.name, 'command');
  writeFileSync(`${file}.tmp`, command, { flag: 'wx' });
  renameSync(`${file}.tmp`, file);
  await until(line, () => !existsSync(file) && who.log.includes(reply));
}

async function checkHelp(who, role) {
  const manages = role === 'operator' || who === server;
  const end = 'Only the creator can confirm publication.';
  let expected;
  for (const line of [
    'litescape',
    'litescape help',
    'litescape --help',
    'litescape live help',
    'litescape live --help',
  ]) {
    if (who === server) {
      server.log = '';
      command(line);
      await until(line, () => server.log.includes(end));
    } else await playerCommand(who, line, end, line);
    const help = who.log.slice(who.log.indexOf('Litescape live links'), who.log.indexOf(end));
    assert(help.includes('litescape live — check status'));
    assert.equal(help.includes('/litescape'), who !== server);
    assert.equal(help.includes('publish-persistent <approval>'), role === 'creator');
    for (const verb of ['inspect', 'grant ', 'grant-persistent', 'revoke']) assert.equal(help.includes(verb), manages);
    assert.doesNotMatch(help, /https?:|[a-f0-9]{16}|River|minecraft:|[a-f0-9]{8}-[a-f0-9]{4}/);
    expected ??= help;
    assert.equal(help, expected);
  }
  if (who !== server) {
    for (const prefix of ['litescape ', 'litescape live ']) {
      await playerCommand(who, prefix, 'Completions done', `${prefix}?`);
      for (const word of ['help', '--help']) assert(who.log.includes(`Complete ${word}`));
      if (prefix.includes('live')) assert.equal(who.log.includes('Complete inspect'), manages);
    }
  }
  process.stdout.write(`Help aliases and role filtering passed for ${role}\n`);
}

async function op(who, enabled) {
  server.log = '';
  command(`${enabled ? 'op' : 'deop'} ${who.name}`);
  await until('operator change', () => server.log.includes(who.name) && server.log.includes('operator'));
}

async function inspect(id, persistent = false) {
  await playerCommand(builder, 'inspect RiverOwner', 'creator must still confirm');
  assert.match(builder.log, /RiverOwner .*River Span.*minecraft:overworld at 0, -60, 0 \(4 × 1 × 1\).*revision/);
  assert.match(builder.log, /\[Grant session\].*\[Allow restarts\]/);
  const verb = persistent ? 'grant-persistent' : 'grant';
  const pattern = /Suggested \/litescape live (grant(?:-persistent)?) ([0-9a-f-]{36}) (\d+)$/gm;
  const suggestion = [...builder.log.matchAll(pattern)].find((match) => match[1] === verb);
  assert(suggestion, 'missing clickable grant');
  assert.equal(suggestion[2], id);
  return { id: suggestion[2], action: suggestion[0].slice('Suggested /litescape live '.length) };
}

async function adminGrant(id, persistent) {
  owner.log = '';
  const { action } = await inspect(id, persistent);
  assert(!owner.log.includes('[Grant session]'));
  await playerCommand(builder, action, 'Waiting for the creator');
  assert(builder.log.includes(persistent ? 'across restarts' : 'until server restart'));
  const code = await until(
    'private prompt',
    () => owner.log.match(/publish(?:-persistent)? ([0-9a-f]{16}) <public title>/)?.[1],
  );
  assert(!builder.log.includes(code));
  await playerCommand(builder, '', 'Waiting for the creator');
  assert(!builder.log.includes(code) && !builder.log.includes('[Add public title]'));
  server.log = '';
  command('litescape live');
  await until('console status', () => server.log.includes('Waiting for the creator'));
  assert(!server.log.includes(code) && !server.log.includes('/litescape'));
  await playerCommand(builder, `publish ${code} Proxy`, 'Only the creator');
  await playerCommand(owner, '', '[Add public title]');
  assert(owner.log.includes(code));
  assert.equal(live.events.length, 0);
  return code;
}

const stone = 'block|minecraft:stone';
async function claims(who, id, edit = {}, denial) {
  const { claimSession: session, shared } = await state(who);
  assert(session);
  return api(who, 'claims', { session, id, updated: shared.find((s) => s.id === id)?.updated, ...edit }, denial);
}

async function checkClaims(id) {
  const { generation } = await claims(owner, id);
  const take = { generation, row: stone, expected: '', name: 'Impostor', owner: 'fake' };
  const results = await Promise.all(players.map((p) => claims(p, id, take)));
  assert.equal(results.filter((r) => r.conflict).length, 1);
  const winner = players[results.findIndex((r) => !r.conflict)];
  const other = winner === owner ? builder : owner;
  for (const who of players) {
    const { rows } = await claims(who, id);
    assert.equal(rows[stone].name, winner.name);
    assert.equal(!!rows[stone].token, who === winner);
    if (who === other) assert.deepEqual(rows, { [stone]: { name: winner.name } });
  }
  const release = { ...take, expected: (await claims(winner, id)).rows[stone].token };
  assert((await claims(other, id, release)).conflict);
  assert.deepEqual((await claims(winner, id, release)).rows, {});
  assert.deepEqual((await claims(other, id)).rows, {});
  if (process.env.CLAIM_DEMO) {
    const { claimDemo } = await import('../web-dev/claim-demo.mjs');
    await claimDemo(players, id, process.env.CLAIM_DEMO);
    for (const who of players) who.nextStatus = Date.now() + 1000; // the closing viewers also polled progress
  }
  assert(!(await claims(builder, id, take)).conflict);
  process.stdout.write('Two clients agreed on one collector, owner-only release and handoff\n');
}

async function checkAdmins(shareId, placement, port) {
  await checkHelp(builder, 'player');
  await playerCommand(builder, 'inspect RiverOwner', '<--[HERE]');
  assert(!builder.log.includes(shareId));
  await op(builder, true);
  await checkHelp(builder, 'operator');
  await playerCommand(builder, 'inspect RiverO?', 'Complete RiverOwner');
  await playerCommand(builder, 'inspect RiverBuilder', 'no shared placements');
  await playerCommand(builder, 'inspect Absent', 'Ask the creator to join');
  const { action, id } = await inspect(shareId);
  const oldSession = (await state(builder)).claimSession;
  mark(builder, 'stop');
  assert.equal(await builder.done, 0);
  builder.child = null;
  server.log = '';
  await boot(port);
  await claims(builder, shareId, { session: oldSession }, /Disconnected/);
  assert((await claims(builder, shareId)).rows[stone].token);
  assert.equal((await claims(owner, shareId)).rows[stone].name, builder.name);
  await playerCommand(builder, action, 'No current selection');
  await inspect(id);
  await op(owner, true);
  await playerCommand(owner, `grant ${id}`, 'No current selection');
  await playerCommand(owner, 'inspect RiverBuilder', 'no shared placements');
  await op(owner, false);
  await playerCommand(builder, `grant ${id}`, 'Waiting for the creator');
  await playerCommand(builder, 'revoke', 'No live grant');
  await until('unpublished approval withdrawn', () => owner.log.includes('Approval withdrawn. Nothing was published.'));
  assert(!owner.log.includes('Public link removal'));
  assert.equal(live.events.length, 0);
  await inspect(id);
  await op(builder, false);
  await playerCommand(builder, `grant ${id}`, '<--[HERE]');
  await playerCommand(builder, 'revoke', '<--[HERE]');
  await op(builder, true);
  await playerCommand(builder, `grant ${id}`, 'No current selection');
  const { action: stale } = await inspect(id);
  await api(owner, `share?id=${placement.id}`, {});
  await playerCommand(builder, `grant ${id}`, 'shared copy changed');
  await inspect(id);
  await playerCommand(builder, stale, 'No current selection');
  await inspect(id);
  await playerCommand(builder, 'indirect grant', 'No live permission', `execute run litescape live grant ${id}`);
  await playerCommand(builder, 'revoke', 'No live grant');
  process.stdout.write(
    'Player autocomplete, private actions, separate operators, reconnect, demotion and stale selections passed\n',
  );
}

async function grant(id, persist) {
  owner.log = '';
  server.log = '';
  command('litescape live inspect RiverOwner');
  await until('console inspection', () => server.log.includes(`grant ${id}`));
  command(`litescape live grant${persist ? '-persistent' : ''} ${id}`);
  await until('grant', () => server.log.includes(`Approved for ${owner.uuid}`));
  return until(
    'owner approval prompt',
    () => owner.log.match(/publish(?:-persistent)? ([0-9a-f]{16}) <public title>/)?.[1],
  );
}

function assertRemoved(file) {
  assert.throws(() => readFileSync(file), { code: 'ENOENT' });
}

async function liveEvent(method) {
  const event = await until(method, () => live.events.shift());
  assert.equal(event.method, method);
  return event;
}

async function haltServer() {
  command('stop');
  assert.equal(await server.done, 0);
  server.child = null;
}

async function startServer() {
  start(server, ['net.fabricmc.loader.impl.launch.knot.KnotServer', 'nogui']);
  await until('server startup', () => server.log.includes('Done ('));
}

function start(who, args) {
  const cwd = join(root, who.name);
  mkdirSync(join(cwd, 'tmp'), { recursive: true });
  mkdirSync(join(cwd, 'home'), { recursive: true });
  const side = who === server ? 'server' : 'client';
  const child = spawn(
    setup.java,
    [
      '-Xmx1536m',
      '-XX:ActiveProcessorCount=3',
      '--enable-native-access=ALL-UNNAMED',
      `-Duser.home=${cwd}/home`,
      `-Djava.io.tmpdir=${cwd}/tmp`,
      `-Dfabric.addMods=${setup[`${side}Mods`]}`,
      '-cp',
      setup[side],
      ...args,
    ],
    { cwd },
  );
  children.add(child);
  who.child = child;
  who.log = '';
  who.done = new Promise((resolve) => {
    child.on('error', (error) => {
      who.log += error.message;
    });
    child.stdin.on('error', (error) => {
      console.error(`${who.name} input failed`, error);
      cleanup();
    });
    child.once('close', (code) => resolve(child.stdin.errored ? 1 : code));
  }).then((code) => {
    children.delete(child);
    return code;
  });
  for (const stream of [child.stdout, child.stderr])
    stream.on('data', (chunk) => {
      who.log = (who.log + chunk).slice(-32000);
    });
}

async function until(label, condition) {
  const end = Date.now() + 120000;
  do {
    for (const who of [server, owner, builder])
      if (who.child && !children.has(who.child)) throw new Error(`${who.name} exited during ${label}`);
    const result = await condition();
    if (result) return result;
    await delay(250);
  } while (Date.now() < end);
  throw new Error(`Timed out waiting for ${label}`);
}

async function api(who, endpoint, data, denial) {
  // The server allows one shared status request per player per 750 ms, even after a refusal.
  const status = endpoint.startsWith('status?');
  if (status && who.nextStatus > Date.now()) await delay(who.nextStatus - Date.now());
  const response = await fetch(`${who.origin}/api/${endpoint}`, {
    redirect: 'error',
    headers: { Origin: who.origin, 'Content-Type': 'application/json' },
    method: data ? 'POST' : 'GET',
    body: JSON.stringify(data),
    signal: AbortSignal.timeout(15000),
  });
  if (status) who.nextStatus = Date.now() + 750;
  const body = await response.json();
  if (denial) {
    assert(!response.ok, `${who.name} unexpectedly allowed ${endpoint}`);
    assert.match(body.error, denial);
  } else assert.equal(response.status, 200, `${who.name} ${endpoint}: ${body.error}`);
  return body;
}

const command = (line) => server.child.stdin.write(`${line}\n`);
const state = (who) => api(who, 'state');
const mark = (who, file) => writeFileSync(join(root, who.name, file), '');

async function boot(port) {
  const address = `127.0.0.1:${port}`;
  if (!server.child) {
    await startServer();
    command('setworldspawn 0 -60 0');
    command('forceload add 0 0');
  }
  for (const who of players) {
    if (who.child) continue;
    const cwd = join(root, who.name);
    mkdirSync(cwd, { recursive: true });
    rmSync(join(cwd, 'stop'), { force: true });
    writeFileSync(
      join(cwd, 'options.txt'),
      'maxFps:24\nrenderDistance:4\npauseOnLostFocus:false\nonboardAccessibility:false\nskipMultiplayerWarning:true\ntutorialStep:none\nsoundCategory_master:0.0\n',
    );
    start(who, [
      ...(process.platform === 'darwin' ? ['-XstartOnFirstThread'] : []),
      'net.fabricmc.loader.impl.launch.knot.KnotClient',
      '--username',
      who.name,
      '--uuid',
      who.uuid.replaceAll('-', ''),
      '--accessToken',
      '0',
      '--assetsDir',
      setup.assets,
      '--assetIndex',
      setup.index,
      '--version',
      '26.3',
      '--width',
      '854',
      '--height',
      '480',
      '--quickPlayMultiplayer',
      address,
    ]);
    who.origin = await until(`${who.name} viewer`, () =>
      origins.find((origin) => who.log.includes(`Litescape at ${origin}/`)),
    );
    await until(`${who.name} join`, () => server.log.includes(`${who.name} joined`));
  }
  for (const [who, other] of [
    [owner, builder],
    [builder, owner],
  ]) {
    await until(`${who.name} online`, async () => {
      const s = await state(who);
      return (
        s.serverMod &&
        !s.singleplayer &&
        s.listed &&
        s.litematica &&
        s.me.uuid === who.uuid &&
        s.server.address === address &&
        s.online.some((p) => p.uuid === other.uuid)
      );
    });
  }
  process.stdout.write(`Both players connected to ${address}\n`);
}

async function stop() {
  for (const who of players) mark(who, 'stop');
  for (const who of players) assert.equal(await who.done, 0);
  command('stop');
  assert.equal(await server.done, 0);
  for (const who of [server, ...players]) who.child = null;
}

async function denied(id) {
  for (const endpoint of ['view', 'status'])
    await api(builder, `${endpoint}?type=shared&id=${id}`, undefined, /no longer shared/);
  // The server sends the updated list before replying to these requests.
  assert.equal((await state(builder)).shared.length, 0);
}

async function progress(id, expected) {
  for (const who of players) {
    await until(`${who.name} progress ${expected}`, async () => {
      const result = await api(who, `status?type=shared&id=${id}`);
      return (
        Buffer.from(result.status, 'base64').equals(Buffer.from(expected)) &&
        result.counts[1] === expected.filter((n) => n === 1).length &&
        result.counts[2] === expected.filter((n) => n === 2).length
      );
    });
  }
  process.stdout.write(`Both clients agree on block status ${expected}\n`);
}

const cleanup = () => {
  for (const child of children) child.kill('SIGKILL');
};
process.on('SIGINT', cleanup);
process.on('SIGTERM', cleanup);
const timeout = setTimeout(cleanup, 600000);
try {
  const socket = createServer().listen(0, '127.0.0.1');
  await once(socket, 'listening');
  const { port } = socket.address();
  socket.close();
  const world = join(root, 'server');
  mkdirSync(world);
  live = await receiver(world);
  const config = join(world, 'config');
  const resume = join(config, 'litweb-live-resume.json');
  const pending = join(config, 'litweb-live-link.json');
  writeFileSync(join(world, 'eula.txt'), 'eula=true\n');
  writeFileSync(join(world, 'whitelist.json'), JSON.stringify(players));
  writeFileSync(
    join(world, 'server.properties'),
    `server-ip=127.0.0.1
server-port=${port}
white-list=true
online-mode=false
enforce-secure-profile=false
spawn-protection=0
max-players=2
view-distance=4
simulation-distance=4
pause-when-empty-seconds=5
gamemode=creative
difficulty=peaceful
generate-structures=false
level-type=minecraft:flat
level-seed=816742
`,
  );
  await boot(port);
  command(`tp ${owner.name} 3.5 -60 3.5`);
  command('fill 0 -60 6 1 -60 6 minecraft:stone');
  command('fill 2 -60 6 3 -60 6 minecraft:oak_planks');
  mark(owner, 'create');
  const placement = await until('Litematica placement', async () => (await state(owner)).placements[0]);
  rmSync(join(root, owner.name, 'create'));
  const { id } = await api(owner, `share?id=${placement.id}`, {});
  const shared = async (who) => (await state(who)).shared.find((s) => s.id === id);
  await until('private copy', async () => (await shared(owner))?.access === 'private');
  await denied(id);
  await api(owner, 'access', { id, access: 'players', players: { [builder.uuid]: builder.name } });
  const invitation = await until('invitation', () => shared(builder));
  assert.equal(invitation.answer, 'pending');
  await api(builder, `answer?accept=true&id=${id}`, {});
  await until('acceptance', async () => (await shared(builder))?.answer === 'accepted');
  await api(builder, 'access', { id, access: 'everyone', players: {} }, /operator/);
  await checkClaims(id);
  await progress(id, [2, 2, 2, 2]);
  mark(builder, 'place');
  command(`tp ${builder.name} 0.5 -60 -2.5`);
  command(`item replace entity ${builder.name} hotbar.0 with minecraft:stone 2`);
  await progress(id, [1, 2, 2, 2]);
  rmSync(join(root, builder.name, 'place'));
  await until('builder credit', async () => (await shared(owner)).contributors[builder.uuid]?.placed === 1);
  await playerCommand(owner, 'publish Bridge', 'No live permission');
  assert(owner.log.includes('inspect RiverOwner'));
  await checkAdmins(id, placement, port);
  const firstApproval = await adminGrant(id, false);
  await checkHelp(owner, 'creator');
  await checkHelp(server, 'console');
  command(`execute as ${owner.name} run litescape live publish ${firstApproval} Indirect`);
  await until('indirect command denied', () => owner.log.includes('No live permission'));
  process.stdout.write('Indirect publish as the owner denied with current approval\n');
  await op(builder, false);
  await playerCommand(builder, `publish ${firstApproval} Bridge`, 'No live permission');
  await playerCommand(owner, 'publish-persistent Bridge', 'ends on server restart');
  assert.equal(live.events.length, 0);
  await playerCommand(owner, `publish ${firstApproval} Bridge`, 'Publishing');
  const first = await liveEvent('PUT');
  checkPlan(first, 'Bridge');
  await until('copyable public link', () => owner.log.includes('[Copy public link]'));
  await playerCommand(owner, 'stop', 'removal pending');
  assert.equal((await liveEvent('DELETE')).path, first.path);
  await until('owner stop', () => server.log.includes('Public link removed'));
  const revisedApproval = await grant(id, true);
  const delayed = Promise.withResolvers();
  live.service.waitForCreate = delayed.promise;
  await playerCommand(owner, `publish-persistent ${revisedApproval} Bridge`, 'Publishing');
  const changed = await liveEvent('PUT');
  command('litescape live');
  await until('console status during publication', () => server.log.includes('Publishing “Bridge”'));
  assert(!server.log.includes('/litescape') && !server.log.includes('live stop'));
  writeFileSync(pending, 'truncated');
  await api(owner, `share?id=${placement.id}`, {});
  await until('grant withdrawn during PUT', () => owner.log.includes('Live publishing stopped'));
  await delay(500);
  assert.equal(live.events.length, 0);
  const repaired = JSON.parse(readFileSync(pending, 'utf8'));
  assert.equal(repaired.removalOnly, true);
  assert.equal(`/api/live/${repaired.id}`, changed.path);
  assertRemoved(resume);
  delayed.resolve();
  assert.equal((await liveEvent('DELETE')).path, changed.path);
  await until('revision change', () => server.log.includes('Public link removed'));
  assert.equal(live.service.active, undefined);
  await op(builder, true);
  const revoked = await adminGrant(id, false);
  await playerCommand(owner, `publish ${revoked} Bridge`, 'Publishing');
  const revocable = await liveEvent('PUT');
  await until('active grant', () => owner.log.includes('[Copy public link]'));
  await playerCommand(builder, '', 'Publishing “Bridge”');
  assert(!builder.log.includes('/live/'));
  await playerCommand(builder, 'revoke', 'removal pending');
  assert.equal((await liveEvent('DELETE')).path, revocable.path);
  await until('operator revoke', () => server.log.includes('Public link removed'));
  await op(builder, false);
  process.stdout.write('Operator revoked active link after separate owner consent\n');
  const sessionApproval = await grant(id, false);
  await playerCommand(owner, `publish ${firstApproval} Bridge`, 'Use the current approval');
  await playerCommand(owner, `publish ${sessionApproval} Bridge`, 'Publishing');
  const session = await liveEvent('PUT');
  checkPlan(session, 'Bridge');
  await stop();
  writeFileSync(
    join(world, 'ops.json'),
    JSON.stringify([{ name: owner.name, uuid: owner.uuid, level: 3, bypassesPlayerLimit: false }]),
  );
  await boot(port);
  await playerCommand(owner, 'inspect RiverOwner', '<--[HERE]');
  await op(owner, false);
  process.stdout.write('Level 3 operator denied live administration\n');
  assert.equal((await liveEvent('DELETE')).path, session.path);
  await playerCommand(owner, 'publish Bridge', 'No live permission');
  for (const who of players) {
    const share = await shared(who);
    assert.equal(share.access, 'players');
    assert.equal(share.owner, owner.uuid);
    assert.equal(share.players[builder.uuid], builder.name);
    assert.equal(share.contributors[builder.uuid].placed, 1);
    assert.equal(share.manage, who === owner);
    if (who === builder) assert.equal(share.answer, 'accepted');
    const view = await api(who, `view?type=shared&id=${id}`);
    assert(view.palette.some((block) => block?.n === 'minecraft:oak_planks'));
  }
  await progress(id, [1, 2, 2, 2]);
  const { generation } = await claims(builder, id);
  const take = { generation, row: stone, expected: '', updated: (await shared(builder)).updated };
  assert(!(await claims(builder, id, take)).conflict);
  await api(owner, 'access', { id, access: 'private', players: {} });
  await until('revocation', async () => !(await shared(builder)));
  await claims(builder, id, take, /no longer shared/);
  await claims(builder, id, {}, /no longer shared/);
  assert.deepEqual((await claims(owner, id)).rows, {});
  await denied(id);
  await api(owner, `view?type=shared&id=${id}`);
  await op(builder, true);
  const operatorTake = { ...take, generation: (await claims(owner, id)).generation };
  assert(!(await claims(builder, id, operatorTake)).conflict);
  await api(owner, 'access', { id, access: 'private', players: {} });
  assert.equal((await claims(owner, id)).rows[stone].name, builder.name);
  await op(builder, false);
  await claims(builder, id, operatorTake, /no longer shared/);
  // A new invitation before the next authorized poll must not revive the former operator's claim.
  await api(owner, 'access', { id, access: 'players', players: { [builder.uuid]: builder.name } });
  assert.deepEqual((await claims(owner, id)).rows, {});
  await api(owner, 'access', { id, access: 'private', players: {} });
  await op(builder, true);
  const persistentApproval = await adminGrant(id, true);
  await playerCommand(owner, 'publish Bridge', 'continues after server restarts');
  await playerCommand(owner, `publish-persistent ${persistentApproval} River Span`, 'Publishing');
  process.stdout.write('Persistent grant explicitly confirmed by owner\n');
  const publication = await liveEvent('PUT');
  checkPlan(publication, 'River Span');
  assert.notEqual(publication.path, session.path);
  await playerCommand(builder, 'stop', 'Only the creator');
  mark(owner, 'stop');
  assert.equal(await owner.done, 0);
  owner.child = null;
  command('setblock 1 -60 0 minecraft:stone');
  const update = await liveEvent('PATCH');
  assert.equal(update.path, publication.path);
  assert.deepEqual([...Buffer.from(update.body.status, 'base64')], [1, 1, 2, 2]);
  assert.deepEqual(Object.keys(update.body).sort(), ['observedAt', 'status', 'version']);
  command('forceload remove all');
  mark(builder, 'stop');
  assert.equal(await builder.done, 0);
  builder.child = null;
  await haltServer();
  const saved = readFileSync(resume, 'utf8');
  const link = readFileSync(pending, 'utf8');
  await startServer();
  command('execute unless loaded 0 -60 0 run say unloaded-before');
  await until('unloaded chunk', () => server.log.includes('unloaded-before'));
  const resumed = await liveEvent('PATCH');
  assert.equal(resumed.path, publication.path);
  assert.deepEqual([...Buffer.from(resumed.body.status, 'base64')], [1, 1, 2, 2]);
  command('execute unless loaded 0 -60 0 run say unloaded-after');
  await until('no tickets', () => server.log.includes('unloaded-after'));
  await until('empty server paused', () => server.log.includes('seconds, pausing'));
  rmSync(pending);
  live.service.offline = true;
  command('litescape live stop');
  assert.equal((await liveEvent('DELETE')).path, publication.path);
  assert.deepEqual(JSON.parse(readFileSync(pending, 'utf8')), { ...JSON.parse(link), removalOnly: true });
  assertRemoved(resume);
  assert.equal((await liveEvent('DELETE')).path, publication.path);
  await haltServer();
  live.service.offline = false;
  await startServer();
  assert.equal((await liveEvent('DELETE')).path, publication.path);
  await until('confirmed deletion', () => server.log.includes('Public link removed'));
  await haltServer();
  assertRemoved(resume);
  assertRemoved(pending);
  process.stdout.write('Active record damage repaired before removal, failed DELETE survived restart\n');
  const altered = JSON.parse(saved);
  altered.grant.revision++;
  writeFileSync(resume, JSON.stringify(altered), { flag: 'wx' });
  writeFileSync(pending, link, { flag: 'wx' });
  await startServer();
  assert.equal((await liveEvent('DELETE')).path, publication.path);
  await until('changed grant rejected', () => server.log.includes('Public link removed'));
  await haltServer();
  const active = JSON.parse(link);
  const missing = JSON.stringify({ origin: active.origin, id: active.id });
  const malformed = JSON.stringify({ ...active, removalOnly: 'false' });
  const deleting = JSON.stringify({ ...active, removalOnly: true });
  for (const record of ['invalid', missing, malformed, deleting]) {
    writeFileSync(resume, saved, { flag: 'wx' });
    writeFileSync(pending, record, { flag: 'wx' });
    await startServer();
    assert.equal((await liveEvent('DELETE')).path, publication.path);
    await until('recovered for deletion only', () => server.log.includes('Public link removed'));
    await haltServer();
    assertRemoved(resume);
    assertRemoved(pending);
    assert.equal(live.events.length, 0);
  }
  process.stdout.write('Unreadable, missing, mistyped and removal-only flags never republished after restart\n');
  process.stdout.write(
    'Live permissions, publication, creator disconnect, saved chunk, restart and pending revocation passed\n',
  );
  process.stdout.write('Private access, invitation, progress, restart and revocation passed\n');
} catch (error) {
  for (const who of [server, ...players]) console.error(who.name, who.log?.slice(-2000));
  throw error;
} finally {
  clearTimeout(timeout);
  live?.service.close();
  cleanup();
  await Promise.all([server.done, owner.done, builder.done]);
  rmSync(root, { recursive: true, force: true, maxRetries: 3 });
}
