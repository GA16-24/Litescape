// From the repository root, run the prepareMultiplayer task first. See journeys/README.md.
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';

const setup = JSON.parse(readFileSync('versions/26.3/build/multiplayer.json'));
// The dedicated server derives these UUIDs from OfflinePlayer:<name>.
const owner = { name: 'RiverOwner', uuid: 'adb9ec66-577b-31b7-a6af-8354f376f9b6' };
const builder = { name: 'RiverBuilder', uuid: '70648097-5c9b-3f76-98d2-6cec5c348cd7' };
const players = [owner, builder];
const origins = Array.from({ length: 10 }, (_, i) => `http://127.0.0.1:${8723 + i}`);
const root = mkdtempSync(join(tmpdir(), 'litescape-pair-'));
const server = { name: 'server' };
const children = new Set();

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
  start(server, ['net.fabricmc.loader.impl.launch.knot.KnotServer', 'nogui']);
  await until('server startup', () => server.log.includes('Done ('));
  command('setworldspawn 0 -60 0');
  command('forceload add 0 0');
  for (const who of players) {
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
  await progress(id, [2, 2, 2, 2]);
  mark(builder, 'place');
  command(`tp ${builder.name} 0.5 -60 -2.5`);
  command(`item replace entity ${builder.name} hotbar.0 with minecraft:stone 2`);
  await progress(id, [1, 2, 2, 2]);
  rmSync(join(root, builder.name, 'place'));
  await until('builder credit', async () => (await shared(owner)).contributors[builder.uuid]?.placed === 1);
  await stop();
  await boot(port);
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
  await api(owner, 'access', { id, access: 'private', players: {} });
  await until('revocation', async () => !(await shared(builder)));
  await denied(id);
  await api(owner, `view?type=shared&id=${id}`);
  await stop();
  process.stdout.write('Private access, invitation, progress, restart and revocation passed\n');
} catch (error) {
  for (const who of [server, ...players]) console.error(who.name, who.log?.slice(-2000));
  throw error;
} finally {
  clearTimeout(timeout);
  cleanup();
  await Promise.all([server.done, owner.done, builder.done]);
  rmSync(root, { recursive: true, force: true, maxRetries: 3 });
}
