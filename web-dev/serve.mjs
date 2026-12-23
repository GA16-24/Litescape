// Serves the web app with the API from `./gradlew :26.3:runClientGameTest`'s fixtures, no Minecraft needed: node
// web-dev/serve.mjs [port] [fixturesDir]. PROBLEMS=<n> seeds n problems; /dev?fix=<k> fixes the k-th; /dev?event=request (&n=10)|
// update|done|dip|change|walkers|changes (&kind=moved|apart|many) fires an event (see each below). /api/shaders/* goes to
// ./gradlew :26.3:shaderDev on port 8195. OPEN_LOOK=<dir> shows the open look with <dir>/minecraft/block/stone.png and so on.

import { readFile, writeFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import { homedir } from 'node:os';
import { basename, dirname, extname, join, normalize } from 'node:path';
import {
  blockOf,
  blocksOf,
  blockTable,
  namesOf,
  replacements,
  schematicFiles,
  sectionsBody,
  viewOf,
} from '../desktop/farm.js';
import { readSchematic } from '../desktop/litematic.js';
import { replaceBlocks } from '../desktop/replace.js';

const root = new URL('../src/client/resources/web/', import.meta.url).pathname;
const port = +(process.argv[2] || 8194);
const fx =
  process.argv[3] || new URL('../versions/26.3/build/run/clientGameTest/litweb-fixtures/', import.meta.url).pathname;
const types = {
  '.html': 'text/html',
  '.js': 'text/javascript',
  '.css': 'text/css',
  '.png': 'image/png',
  '.svg': 'image/svg+xml',
  '.json': 'application/json',
};
const json = async (f) => JSON.parse(await readFile(join(fx, f), 'utf8'));

// app: the desktop app, with the schematic files in the folder given as a third argument; it saves swapped ones beside them
let mode = 'full'; // full | offline | noworld | menu | empty | preview | older | phone | app (toggle with /dev?mode=...)
let olderVersion; // /dev?mode=older&version=0.3.3: the version that older server says it runs; older servers don't say
const started = Date.now();
const openLook = process.env.OPEN_LOOK;
const look = openLook && 'open';
// Phone access in Settings (Phone.java), with one paired tablet. mode=phone serves the page as that tablet sees it.
const phone = { on: false, keep: false };
const phoneJson = () =>
  phone.on
    ? {
        ...phone,
        address: '192.168.1.20:8723',
        url: 'http://192.168.1.20:8723/?pair=3dc4d5e4.MsfqdfKs2bp6q-pBYLUFkDf6ZL4GU6-Dm3cNVE8Zl3w',
        devices: [{ address: '192.168.1.31', seen: Date.now() - 4000 }],
      }
    : phone;
const state = await json('state-3.json');
const appFiles = () => (process.argv[4] ? schematicFiles([process.argv[4]]) : []);
let table;
const localTable = () => {
  table ??= blockTable(join(homedir(), '.litescape', 'blocks', '26.3')) ?? null;
  return table;
};
// The game test's two-dimension farm: which recorded ids were its Overworld and Nether parts. Older fixtures lack it.
const parts = await json('parts.json').catch(() => null);
// Alice's Item Sorter, which the game test also builds. Older fixtures lack it, and the cottage stands in.
const sorter = await json('view-sorter.json').catch(() => null);

const seeded = +process.env.PROBLEMS || 0;
const fixed = new Set(); // block indices /dev?fix= fixed
let progress = ''; // '' advances with time, 'done' is all placed, 'dip' all but one block
const requests = []; // share requests added with /dev?event=request
let sorterUpdated = 0; // when /dev?event=update last updated Alice's Item Sorter
let bobChanged = false; // /dev?event=change: bob's copy of the cottage has other blocks now

const substitutes = new Map(); // build id -> the list /api/substitutes last saved; the fixtures' own until then
const showMe = new Set(); // shared ids where the page switched on "Show others where I am"
let walkers = true; // /dev?event=walkers: Alice and bob leave the cottage, or come back
let earlier = ''; // /dev?event=changes: '' (no earlier copy of the shared cottage), 'in place', 'moved', 'apart' or 'many'

// What Changes.java would send for the shared cottage: its top two layers added, planks gone from the middle, a wall changed.
async function changes() {
  if (earlier === 'apart')
    return { apart: true, materials: { 'minecraft:stone_bricks': 64, 'minecraft:oak_stairs': -12 } };
  if (earlier === 'many')
    return {
      added: 120000,
      removed: 2400,
      changed: 310,
      materials: { 'minecraft:stone': 118000, 'minecraft:dirt': -2400 },
    };
  const v = await json('view-shared.json');
  const blocks = new Uint16Array(new Uint8Array(Buffer.from(v.blocks, 'base64')).buffer);
  const [dx, dy, dz, sx, sy, sz] = v.inner;
  const states = ['minecraft:air'];
  const id = (s) => (states.includes(s) ? states.indexOf(s) : states.push(s) - 1);
  const out = { added: 0, removed: 0, changed: 0, materials: {}, states, at: [], was: [], now: [] };
  const add = (kind, at, was, now) => {
    out[kind]++;
    for (const [s, d] of [
      [was, -1],
      [now, 1],
    ])
      if (s) out.materials[s.split('[')[0]] = (out.materials[s.split('[')[0]] || 0) + d;
    out.at.push(...at);
    out.was.push(was ? id(was) : 0);
    out.now.push(now ? id(now) : 0);
  };
  for (let y = 0; y < sy; y++)
    for (let z = 0; z < sz; z++)
      for (let x = 0; x < sx; x++) {
        const b = blocks[((y + dy) * v.size[2] + z + dz) * v.size[0] + x + dx];
        const e = v.palette[b];
        const s = !e || e.air || b >= v.terrainFrom ? null : e.n + (e.p ? `[${e.p}]` : '');
        const at = [v.origin[0] + dx + x, v.origin[1] + dy + y, v.origin[2] + dz + z];
        if (s && y >= sy - 2) add('added', at, null, s);
        else if (!s && y === sy >> 1 && out.removed < 12 && (x * 31 + z * 17) % 11 === 0)
          add('removed', at, 'minecraft:oak_planks', null);
        else if (s && y > 2 && y < sy >> 1 && x === 0)
          add('changed', at, s === 'minecraft:cobblestone' ? 'minecraft:stone' : 'minecraft:cobblestone', s);
      }
  for (const k of Object.keys(out.materials)) if (!out.materials[k]) delete out.materials[k];
  return earlier === 'moved' ? { ...out, moved: true } : out;
}

// Alice walks a circle on the cottage's ground floor and bob looks around on its roof, as the server would send them.
function players(id) {
  const c = state.shared[0];
  if (!walkers || id !== c?.id) return [];
  const [x, y, z] = c.origin;
  const a = (Date.now() / 6000) * Math.PI;
  const alice = [x + 10 + 5 * Math.cos(a), y + 1 + 1.62, z + 9 + 5 * Math.sin(a)];
  const r1 = (v) => Math.round(v * 10) / 10;
  return [
    { uuid: ALICE, name: 'Alice_Mines', at: alice.map(r1), yaw: Math.round((a * 180) / Math.PI), pitch: 10 },
    { uuid: BOB, name: 'bob', at: [x + 7.5, y + 14 + 1.62, z + 5.5], yaw: Math.round(Math.sin(a) * 70), pitch: 30 },
  ];
}

// Live progress: every 2 s, mark the lowest still-missing blocks as placed. `subs` re-judges the wrong and substituted
// blocks the fixture recorded what was placed at, after the page changed what the build accepts.
async function status(file, subs, swaps) {
  const s = await json(file);
  const st = Buffer.from(s.status, 'base64');
  if ((subs && s.placed) || swaps) {
    const v = await json(file.replace('status-', 'view-'));
    const raw = Buffer.from(v.blocks, 'base64');
    const blocks = new Uint16Array(raw.buffer.slice(raw.byteOffset, raw.byteOffset + raw.length));
    const [sx, , sz] = v.size;
    const [dx, dy, dz, ix, , iz] = v.inner || [0, 0, 0, sx, 0, sz];
    const want = (i) =>
      v.palette[blocks[((((i / (ix * iz)) | 0) + dy) * sz + (((i / ix) | 0) % iz) + dz) * sx + (i % ix) + dx]]?.n;
    for (const [k, use] of Object.entries((subs && s.placed) || {})) st[+k] = subs[want(+k)]?.includes(use) ? 7 : 3;
    // Swapped blocks: where the world has the original block, the swapped plan calls it wrong.
    const from = new Set((swaps || []).map(([a]) => a));
    for (let i = 0; i < st.length; i++) if ((st[i] === 1 || st[i] === 7 || st[i] === 8) && from.has(want(i))) st[i] = 3;
  }
  if (seeded) {
    // Not in the ground, with a kind that fits the block: redstone setting, state for blocks with any, else block.
    const v = await json('view-placement.json');
    const raw = Buffer.from(v.blocks, 'base64');
    const blocks = new Uint16Array(raw.buffer.slice(raw.byteOffset, raw.byteOffset + raw.length));
    const placed = [];
    for (let i = 0; i < st.length; i++)
      if (st[i] === 1 && !/:(dirt|grass_block|stone)$/.test(v.palette[blocks[i]]?.n)) placed.push(i);
    const every = Math.max(1, Math.floor(placed.length / seeded));
    for (let k = 0; k < seeded && k * every < placed.length; k++) {
      const e = v.palette[blocks[placed[k * every]]];
      st[placed[k * every]] = !e?.p ? 3 : /redstone|repeater|comparator|observer|piston|hopper|lever/.test(e.n) ? 6 : 4;
    }
  }
  for (const i of fixed) st[i] = 1;
  const steps = Math.floor((Date.now() - started) / 2000);
  let budget = progress ? Infinity : steps * 25;
  for (let i = 0; i < st.length && budget > 0; i++)
    if (st[i] === 2 || (progress && st[i] > 1)) {
      st[i] = 1;
      budget--;
    }
  if (progress === 'dip') st[st.indexOf(1)] = 2;
  const counts = new Array(9).fill(0);
  for (const b of st) counts[b]++;
  counts[0] = 0;
  const shortfalls = counts[4] === s.counts[4] ? s.shortfalls : undefined;
  return { ...s, counts, status: st.toString('base64'), shortfalls };
}

async function proxyShaders(req, res, send) {
  const chunks = [];
  for await (const c of req) chunks.push(c);
  try {
    const r = await fetch(`http://127.0.0.1:${process.env.SHADER_API || 8195}${req.url}`, {
      method: req.method,
      body: req.method === 'POST' ? Buffer.concat(chunks) : undefined,
    });
    res.writeHead(r.status, {
      'Content-Type': r.headers.get('content-type') || 'application/json',
      'Cache-Control': 'no-store',
    });
    res.end(Buffer.from(await r.arrayBuffer()));
  } catch {
    send(503, { error: "The shader API isn't running. Start it with ./gradlew :26.3:shaderDev" });
  }
}

// The game test places one block by hand; to show a busy build, pretend two more players help as progress advances.
function withContributors(st) {
  const steps = Math.floor((Date.now() - started) / 2000);
  const shared = st.shared.map((s) => ({
    ...s,
    hash: s.hash || `fixture ${s.id}`,
    author: s.author || 'Kestrel_Builds',
    contributors: {
      ...s.contributors,
      'b6d1f0f2-0000-4000-8000-00000000a1ce': {
        name: 'Alice_Mines',
        placed: 18 + steps * 15,
        last: Date.now() - 20_000,
      },
      '5c2e7a10-0000-4000-8000-000000000b0b': { name: 'bob', placed: 7 + steps * 10, last: Date.now() - 400_000 },
    },
  }));
  // Someone else's share on this server, so Load in Litematica has something to load.
  const theirs = {
    ...shared[0],
    id: SORTER,
    name: 'Item Sorter',
    origin: [61, -63, 1], // copies the cottage share; put it beside the cottage, not on top of it
    owner: ALICE,
    ownerName: 'Alice_Mines',
    mine: false,
    manage: false,
    access: 'everyone',
    ...(sorterUpdated && { updated: sorterUpdated }),
    notes:
      'About 2,800 items an hour with two hoppers per slice.\n\nBuild order: the redstone underneath first, then the chests and hoppers, then the hopper line on top.\nTurn it on: give each filter hopper 18 of its item in the first slot and one renamed stick in each of the other four, then connect the input chest.',
  };
  // Alice also asks to share her lighthouse, so the page shows a share request until you answer it.
  const request = { ...theirs, id: LIGHTHOUSE, name: 'Harbor Lighthouse', origin: [31, -63, 31] };
  // The cottage's Nether half, connected to it, with the portal room the game test built there.
  const hub = parts && {
    ...shared[0],
    id: NETHER_HUB,
    name: 'Nether hub',
    dim: 'minecraft:the_nether',
    origin: [7, 70, 2],
    size: [4, 5, 1],
    margin: 0,
    contributors: {},
    sharedId: undefined,
  };
  const linksOf = (id) => partsOf(id).slice(1);
  return {
    ...st,
    shared: [
      ...[...shared, ...(hub ? [hub] : [])].map((s) => ({
        ...s,
        manage: true,
        answer: 'pending',
        pins: s.pins || [], // fixtures from before pinned notes
        ...access.get(s.id),
        ...notes.get(s.id),
        ...(substitutes.has(s.id) && { substitutes: substitutes.get(s.id) }),
        showMe: showMe.has(s.id),
        links: linksOf(s.id),
      })),
      {
        ...theirs,
        ...(sorter && { origin: sorter.origin, size: sorter.size, margin: 0, substitutes: {} }),
        answer: answers.get(theirs.id) || 'accepted',
      },
      ...copies(shared[0], st.player),
      { ...request, answer: answers.get(LIGHTHOUSE) || 'pending' },
      ...requests.map((r) => ({ ...theirs, ...r, answer: answers.get(r.id) || 'pending' })),
    ].map((s) => ({ ...s, inGame: inGame.has(s.id) })),
    listed: true,
    terrain: { ...st.terrain, positions: true },
    // Fixtures from before "you are here" have no position: stand at the cottage's door.
    me: st.me || { uuid: st.shared[0]?.owner, at: [36.5, -61.4, 0.5], yaw: 20, pitch: 15 },
    placements: st.placements.map((p) => ({
      ...p,
      author: p.author || 'Kestrel_Builds',
      ...(substitutes.has(p.id) && { substitutes: substitutes.get(p.id) }),
    })),
    ...servers(st),
  };
}

// Other players' copies of the cottage at its spot, which the sidebar groups with yours, and one with other blocks.
function copies(cottage, player) {
  const copy = (n, ownerName, name, more) => ({
    ...cottage,
    id: `a7d0c3a2-6666-4000-8000-00000000000${n}`,
    owner: `a7d0c3a2-6666-4000-8000-0000000000a${n}`,
    ownerName,
    name,
    mine: false,
    manage: false,
    access: 'everyone',
    contributors: {},
    sharedId: undefined,
    updated: started - n * 3600e3,
    ...more,
  });
  return [
    copy(1, 'Alice_Mines', 'Cottage', { owner: ALICE, answer: 'accepted' }),
    copy(2, 'bob', 'Starter cottage', { owner: BOB, answer: 'pending', ...(bobChanged && { hash: 'changed' }) }),
    copy(3, 'carol', 'cottage copy', { answer: 'denied' }),
    copy(4, 'Eve', 'Cottage', { answer: 'accepted', access: 'players', players: { [cottage.owner]: player } }),
    copy(5, 'dave', 'Cottage, stone roof', { answer: 'accepted', hash: 'stone-roof' }),
  ].map((s) => ({ ...s, answer: answers.get(s.id) || s.answer }));
}

// Access changes made in the page, by shared id (the real server keeps them in index.json).
const access = new Map();
const notes = new Map(); // shared id -> { notes, pins } saved in the page
const inGame = new Set(); // shared ids loaded in Litematica from the page
const ALICE = 'b6d1f0f2-0000-4000-8000-00000000a1ce';
const BOB = '5c2e7a10-0000-4000-8000-000000000b0b';
const LIGHTHOUSE = 'a7d0c3a2-1111-4000-8000-00000000beef';
const SORTER = 'a7d0c3a2-3333-4000-8000-00000000beef';
const NETHER_HUB = 'a7d0c3a2-4444-4000-8000-00000000beef';
/** The id, then every part connected to it. */
const partsOf = (id) => [
  id,
  ...[...links]
    .map((l) => l.split('|'))
    .filter((p) => p.includes(id))
    .map((p) => p.find((x) => x !== id)),
];
// Connected parts, as "idA|idB"; the cottage starts connected to its Nether half.
const links = new Set(parts ? [`${state.shared[0]?.id}|${NETHER_HUB}`] : []);
// Share requests answered in the page, by shared id.
const answers = new Map();

// The world the game test ran in, plus a remembered server whose list was saved on an earlier visit.
function servers(st) {
  const here = { key: 'world:/saves/litweb-test', name: 'Test World', address: 'Singleplayer' };
  const s0 = st.shared[0];
  const saved = [
    {
      ...s0,
      id: LIGHTHOUSE,
      name: 'Harbor Lighthouse',
      origin: [31, -63, 31],
      owner: ALICE,
      ownerName: 'Alice_Mines',
      mine: false,
      manage: false,
      access: 'players',
      players: { [st.shared[0]?.owner]: st.player },
    },
    {
      ...s0,
      id: 'a7d0c3a2-2222-4000-8000-00000000beef',
      name: 'Spawn Market',
      origin: [1, -63, 31],
      owner: BOB,
      ownerName: 'bob',
      mine: false,
      hash: 'market',
    },
  ];
  saved.push({ ...saved[1], id: 'a7d0c3a2-2222-4000-8000-0000000000a1', owner: ALICE, ownerName: 'Alice_Mines' });
  return {
    server: here,
    online: [
      { uuid: ALICE, name: 'Alice_Mines' },
      { uuid: BOB, name: 'bob' },
    ],
    servers: [
      { ...here, seen: Date.now(), shared: st.shared },
      {
        key: 'server:smp.kestrel.net',
        name: 'Kestrel SMP',
        address: 'smp.kestrel.net',
        seen: started - 2 * 86400e3,
        shared: saved,
      },
    ],
  };
}

createServer(async (req, res) => {
  const url = new URL(req.url, 'http://x');
  const send = (code, body, type = 'application/json') => {
    res.writeHead(code, { 'Content-Type': type, 'Cache-Control': 'no-store' });
    res.end(typeof body === 'string' || Buffer.isBuffer(body) ? body : JSON.stringify(body));
  };
  try {
    if (url.pathname === '/dev' && url.searchParams.has('fix')) {
      const st = Buffer.from((await status('status-placement.json')).status, 'base64');
      const list = [...st.keys()].filter((i) => st[i] === 3 || st[i] === 4 || st[i] === 6);
      const i = list[+url.searchParams.get('fix') - 1];
      if (i != null) fixed.add(i);
      return send(200, { fixed: i ?? null, left: list.length - (i != null) });
    }
    if (url.pathname === '/dev' && url.searchParams.has('event')) {
      const event = url.searchParams.get('event');
      if (event === 'request') {
        const names = ['Iron Farm', 'Sugar Cane Farm', 'Wool Farm', 'Witch Hut', 'Bamboo Farm', 'Gold Farm'];
        for (let i = 0, n = +(url.searchParams.get('n') || 1); i < n; i++)
          requests.push({
            id: `a7d0c3a2-5555-4000-8000-${String(requests.length).padStart(12, '0')}`,
            name: `${names[requests.length % names.length]} ${requests.length + 1}`,
            owner: BOB,
            ownerName: 'bob',
            origin: [31 + 20 * (requests.length % 4), -63, 61],
            updated: Date.now(),
          });
      } else if (event === 'update') sorterUpdated = Date.now();
      else if (event === 'change') bobChanged = !bobChanged;
      else if (event === 'walkers') walkers = !walkers;
      else if (event === 'changes') earlier = url.searchParams.get('kind') || (earlier ? '' : 'in place');
      else if (event === 'done' || event === 'dip') progress = event;
      else return send(400, { error: `Unknown event ${event}` });
      return send(200, { event });
    }
    if (url.pathname === '/dev') {
      mode = url.searchParams.get('mode') || 'full';
      olderVersion = url.searchParams.get('version') || undefined;
      return send(200, { mode });
    }
    if (url.pathname.startsWith('/api/') && mode === 'offline') {
      res.destroy();
      return;
    }
    if (
      mode === 'phone' &&
      url.pathname.startsWith('/api/') &&
      !/^\/api\/(state|view|changes|status|portals|players|skin|blocks|block|names)$/.test(url.pathname)
    )
      return send(403, 'A paired device can only look', 'text/plain');
    if (url.pathname === '/api/phone') {
      if (req.method === 'POST') {
        phone.on = url.searchParams.get('on') === 'true';
        phone.keep = phone.on && url.searchParams.get('keep') === 'true';
      }
      return send(200, phoneJson());
    }
    if (url.pathname.startsWith('/api/shaders')) return proxyShaders(req, res, send);
    switch (url.pathname) {
      case '/api/state':
        if (mode === 'app')
          return send(200, {
            app: true,
            inWorld: false,
            version: state.version,
            look,
            servers: [],
            files: appFiles().map(({ id, name, modified }) => ({ id, name, modified })),
          });
        if (mode === 'noworld') return send(200, { inWorld: false, version: state.version, servers: [] });
        if (mode === 'menu')
          return send(200, { inWorld: false, version: state.version, servers: withContributors(state).servers });
        if (mode === 'preview') return send(200, await json('state-2.json'));
        if (mode === 'empty') return send(200, { ...state, selection: undefined, placements: [], shared: [] });
        if (mode === 'older') {
          // A dedicated server on an older Litescape, with the same fixture state; only the footer notice changes.
          const st = withContributors(state);
          const olderServer = { version: olderVersion, mine: '0.3.4' }; // newer than 0.3.2 (the last release that doesn't send its version) and than a 0.3.3 server
          const server = { ...st.server, name: 'Oakridge SMP', address: 'play.oakridge.net' };
          const servers = st.servers.map((s) => (s.key === server.key ? { ...s, ...server } : s));
          return send(200, { ...st, server, servers, singleplayer: false, olderServer });
        }
        return send(200, { ...withContributors(state), phone: mode === 'phone' || undefined, look });
      case '/api/view/sections': {
        const f = appFiles().find((f) => f.id === url.searchParams.get('id'));
        if (!f) return send(404, { error: 'That schematic file is gone' });
        return send(200, sectionsBody(readSchematic(f.path)), 'application/octet-stream');
      }
      case '/api/view': {
        await new Promise((r) => setTimeout(r, 250));
        if (url.searchParams.get('type') === 'file') {
          const f = appFiles().find((f) => f.id === url.searchParams.get('id'));
          if (!f) return send(404, { error: 'That schematic file is gone' });
          const s = readSchematic(f.path);
          return send(200, {
            ...viewOf(s, localTable(), f.id, f.modified),
            name: s.name || f.name,
            modified: f.modified,
          });
        }
        // Of the remembered server's two schematics, only the lighthouse was opened there before.
        if (url.searchParams.get('server') && !url.searchParams.get('id').includes('1111'))
          return send(404, { error: 'not-saved' });
        if (url.searchParams.get('id') === NETHER_HUB) return send(200, await json('view-nether.json'));
        if (url.searchParams.get('id') === SORTER && sorter) return send(200, sorter);
        if (url.searchParams.get('type') === 'placement' && url.searchParams.get('margin') === '16')
          return send(200, await json('view-preview.json').catch(() => json('view-placement.json')));
        const view = await json(`view-${url.searchParams.get('type')}.json`);
        if (earlier && url.searchParams.get('id') === state.shared[0]?.id) view.changed = true;
        return send(200, view);
      }
      case '/api/changes': {
        await new Promise((r) => setTimeout(r, 300));
        if (!earlier || url.searchParams.get('id') !== state.shared[0]?.id)
          return send(404, { error: 'No earlier copy of this build' });
        return send(200, await changes());
      }
      case '/api/portals': {
        // The test's portal check, with its part ids swapped for the cottage and its Nether hub.
        await new Promise((r) => setTimeout(r, 400));
        const id = url.searchParams.get('id');
        const as = { [parts.overworld]: state.shared[0].id, [parts.nether]: NETHER_HUB };
        const swap = (p) => ({ ...p, part: as[p.part], in: as[p.in] });
        const here = partsOf(id);
        const list = (await json('portals.json')).portals.map(swap).filter((p) => here.includes(p.part));
        return send(200, { portals: list.map((p) => (here.includes(p.in) ? p : { ...p, in: undefined })) });
      }
      case '/api/link': {
        await new Promise((r) => setTimeout(r, 300));
        const pair = [url.searchParams.get('id'), url.searchParams.get('other')].sort().join('|');
        const [a, b] = pair.split('|');
        for (const l of [...links]) if (l === `${a}|${b}` || l === `${b}|${a}`) links.delete(l);
        if (url.searchParams.get('linked') !== 'false') links.add(pair);
        return send(200, {});
      }
      case '/api/status': {
        const subs = substitutes.get(url.searchParams.get('id'));
        const file = url.searchParams.get('id') === SORTER && sorter ? 'sorter' : url.searchParams.get('type');
        const swaps = url.searchParams.has('swaps') ? JSON.parse(url.searchParams.get('swaps')) : null;
        const { counts, ...rest } = await status(`status-${file}.json`, subs, mode === 'older' ? null : swaps);
        const swapped = swaps && { swapped: mode !== 'older' };
        return send(
          200,
          url.searchParams.has('counts')
            ? { counts, contentsOff: rest.contentsOff, ...swapped }
            : { counts, ...rest, ...swapped },
        );
      }
      case '/api/placement/save':
        // In game the mod writes the swapped copy to Litematica's schematics folder; here nothing is written.
        return send(200, { name: `${url.searchParams.get('name')}.litematic` });
      case '/api/file/save': {
        // As the app saves, without its dialog: next to the file, named "<file> (replaced).litematic".
        const f = appFiles().find((f) => f.id === url.searchParams.get('id'));
        if (!f || !/\.litematic$/i.test(f.path))
          return send(400, { error: 'Only .litematic files can be saved with replaced blocks' });
        const chunks = [];
        for await (const c of req) chunks.push(c);
        const states = replacements(readSchematic(f.path), localTable(), JSON.parse(Buffer.concat(chunks)).states);
        if (!states) return send(400, { error: 'Unknown block in a swap' });
        const dest = join(dirname(f.path), `${basename(f.path, '.litematic')} (replaced).litematic`);
        await writeFile(dest, replaceBlocks(await readFile(f.path), states));
        return send(200, { id: appFiles().find((g) => g.path === dest)?.id });
      }
      case '/api/blocks':
      case '/api/block': {
        // From the game test's recording, else from this computer's block table (BlockTable.java) for any other block.
        const n = url.searchParams.get('n') || '';
        const name = url.pathname === '/api/blocks' ? 'blocks.json' : `block-${n.replace(/^minecraft:/, '')}.json`;
        const recorded = /^[a-z0-9_.-]+\.json$/.test(name) && (await json(name).catch(() => null));
        if (recorded) return send(200, recorded);
        const table = localTable();
        const b = table && (url.pathname === '/api/blocks' ? blocksOf(table) : blockOf(table, n));
        return b ? send(200, b) : send(404, { error: 'Unknown block' });
      }
      case '/api/names': {
        // From the game test's recording, else from this computer's block table.
        const code = url.searchParams.get('lang') || '';
        const recorded = /^[a-z_]+$/.test(code) && (await json(`names-${code}.json`).catch(() => null));
        const names = recorded || namesOf(localTable(), code);
        return names ? send(200, names) : send(404, { error: 'Unknown language' });
      }
      case '/api/substitutes': {
        const chunks = [];
        for await (const c of req) chunks.push(c);
        const b = JSON.parse(Buffer.concat(chunks));
        if (
          Object.keys(b.substitutes).some((k) => /repeater|comparator|observer|piston|hopper|dispenser|dropper/.test(k))
        )
          return send(500, { error: "Redstone parts can't be substituted" });
        await new Promise((r) => setTimeout(r, 300));
        substitutes.set(b.id, b.substitutes);
        return send(200, {});
      }
      case '/api/access': {
        const chunks = [];
        for await (const c of req) chunks.push(c);
        const a = JSON.parse(Buffer.concat(chunks));
        if (!['everyone', 'players', 'private'].includes(a.access))
          return send(500, { error: `Unknown access ${a.access}` });
        await new Promise((r) => setTimeout(r, 300));
        access.set(a.id, { access: a.access, players: a.players });
        return send(200, {});
      }
      case '/api/notes':
      case '/api/pins': {
        const chunks = [];
        for await (const c of req) chunks.push(c);
        const n = JSON.parse(Buffer.concat(chunks));
        await new Promise((r) => setTimeout(r, 300));
        notes.set(n.id, {
          ...notes.get(n.id),
          ...(n.pins ? { pins: n.pins } : { notes: n.notes.trim() || undefined }),
        });
        return send(200, {});
      }
      case '/api/players':
        return send(200, { players: players(url.searchParams.get('id')) });
      case '/api/where':
        await new Promise((r) => setTimeout(r, 300));
        showMe[url.searchParams.get('on') === 'true' ? 'add' : 'delete'](url.searchParams.get('id'));
        return send(200, {});
      case '/api/load':
      case '/api/unload':
        await new Promise((r) => setTimeout(r, 400));
        inGame[url.pathname === '/api/load' ? 'add' : 'delete'](url.searchParams.get('id'));
        return send(200, {});
      case '/api/answer':
        await new Promise((r) => setTimeout(r, 300));
        answers.set(url.searchParams.get('id'), url.searchParams.get('accept') === 'true' ? 'accepted' : 'denied');
        return send(200, {});
      case '/api/share':
      case '/api/unshare':
      case '/api/capture':
        await new Promise((r) => setTimeout(r, 600));
        return send(200, {});
    }
    if (url.pathname === '/api/skin') {
      const id = url.searchParams.get('uuid') || '';
      if (!/^[0-9a-f-]{36}$/.test(id)) return send(400, { error: 'Bad player id' });
      return send(200, await readFile(join(fx, 'skins', `${id}.png`)), 'image/png');
    }
    if (openLook && url.pathname.startsWith('/tex/'))
      return send(200, await readFile(join(openLook, normalize(url.pathname.slice(4)))), 'image/png');
    if (url.pathname.startsWith('/tex/')) {
      const png = await readFile(`${join(fx, normalize(url.pathname))}.png`).catch(() =>
        localTable()
          ? readFile(`${join(localTable().dir, normalize(url.pathname))}.png`)
          : Promise.reject(new Error('no texture')),
      );
      return send(200, png, 'image/png');
    }
    // The website's page for schematic files (files.js): /files lets you open your own, /files?show=<name> shows one from
    // the folder given as a third argument, as a page that names one file does. ?status=410 and the like fail instead.
    if (url.pathname === '/files') {
      const show = url.searchParams.get('show');
      const html = await readFile(join(root, 'index.html'), 'utf8');
      const tag = `<meta name="litescape-files" content="${show ? `/files/${encodeURIComponent(show)}${url.search}` : ''}">`;
      return send(200, html.replace('<head>', `<head>${tag.replace(/&/g, '&amp;')}`), 'text/html');
    }
    if (url.pathname.startsWith('/files/')) {
      const status = +url.searchParams.get('status');
      if (status) return send(status, {});
      const f = join(process.argv[4], basename(decodeURIComponent(url.pathname)));
      const data = await readFile(f);
      res.writeHead(200, { 'Content-Type': 'application/octet-stream', 'Content-Length': data.length });
      // In slices, so the download's progress shows.
      for (let i = 0; i < data.length; i += 65536) {
        res.write(data.subarray(i, i + 65536));
        await new Promise((r) => setTimeout(r, +url.searchParams.get('slow') || 0));
      }
      return res.end();
    }
    const file = join(root, normalize(url.pathname === '/' ? '/index.html' : url.pathname));
    send(200, await readFile(file), types[extname(file)] || 'application/octet-stream');
  } catch (e) {
    send(404, { error: String(e.message) });
  }
}).listen(port, '127.0.0.1', () => console.log(`http://127.0.0.1:${port}/`));
