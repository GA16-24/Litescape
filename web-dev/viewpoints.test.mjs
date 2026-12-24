import assert from 'node:assert/strict';
import { test } from 'node:test';
import { OrbitControls } from '../src/client/resources/web/vendor/OrbitControls.js';
import { OrthographicCamera, PerspectiveCamera, Vector3 } from '../src/client/resources/web/vendor/three.module.min.js';
import {
  linkedView,
  restoreCamera,
  savedViews,
  snapshot,
  validView,
  viewAccount,
  viewpointKey,
  viewpointLink,
  viewpointScope,
} from '../src/client/resources/web/viewpoints.js';

const build = {
  size: [8, 6, 10],
  origin: [23, -62, 17],
  palette: [null, { n: 'minecraft:redstone_wire', p: 'power=4' }],
  sec: { at: Int32Array.of(0), data: Uint16Array.of(1, 0, 1) },
  nonAir: 2,
  mats: [{ n: 'minecraft:redstone_wire' }],
};
const state = {
  layerMode: 'below',
  layerY: 3,
  layerChosen: true,
  step: 1,
  filter: 'remaining',
  ghosts: false,
  terrain: 'off',
  spawn: true,
  iso: 0,
};
const eye = new Vector3(7, 6, 12);
const pivot = new Vector3(1, 2, 4);
const camera = new PerspectiveCamera();
camera.position.copy(eye);
const view = snapshot(camera, pivot, 1, state);

for (const blueprint of [false, true]) {
  test(`${blueprint ? 'Blueprint' : 'Perspective'} restores the panned orbit, not the fit centre or unfinished drag`, () => {
    const persp = new PerspectiveCamera();
    const ortho = new OrthographicCamera();
    const active = blueprint ? ortho : persp;
    const controls = new OrbitControls(active);
    controls.enableDamping = true;
    controls.target.copy(pivot);
    active.position.copy(eye);
    if (blueprint) active.zoom = 2.25;
    active.far = 4321;
    controls.update();
    const rotation = active.quaternion.clone();
    const saved = snapshot(active, controls.target, 8.75, state);
    controls.object = blueprint ? persp : ortho;
    controls.object.position.set(9, 2, 7);
    controls.target.set(0, 0, 0);
    controls._sphericalDelta.theta = 1;
    controls._panOffset.set(2, 1, -3);
    active.zoom = 1;
    active.far = 700;
    const restored = restoreCamera(saved, controls, persp, ortho);
    controls.update();
    assert.equal(restored, active);
    assert.equal(persp.far, 4321);
    assert.equal(ortho.far, 4321);
    assert.equal(ortho.near, -4321);
    assert.equal(controls.object, active);
    assert.ok(restored.position.distanceTo(eye) < 1e-10);
    assert.ok(controls.target.equals(pivot));
    assert.ok(restored.quaternion.angleTo(rotation) < 1e-7);
    assert.equal(saved.halfHeight / restored.zoom, 8.75 / (blueprint ? 2.25 : 1));
    assert.equal(controls.enableDamping, true);
  });
}

test('returning from Blueprint keeps close blocks visible in a large build', () => {
  const ortho = new OrthographicCamera();
  const controls = new OrbitControls(ortho);
  const close = { ...view, far: 50000, eye: [1, 2, 5] };
  const restored = restoreCamera(close, controls, new PerspectiveCamera(), ortho);
  controls.update();
  assert.equal(restored.near, 0.05);
  assert.equal(restored.far, close.far);
});

test('scope and content isolate views, even for a same-size overwrite with the same palette counts', async () => {
  const key = await viewpointKey('player:server:file1', build);
  assert.equal(key, await viewpointKey('player:server:file1', structuredClone(build)));
  assert.doesNotMatch(key, /server|player|file1/);
  for (const scope of ['player:server:file2', 'player:other:file1', 'other:server:file1'])
    assert.notEqual(key, await viewpointKey(scope, build));
  for (const change of [
    { size: [8, 7, 10] },
    { origin: [0, 0, 0] },
    { sec: { ...build.sec, data: Uint16Array.of(1, 1, 0) } },
    { palette: [null, { ...build.palette[1], p: 'power=3' }] },
  ])
    assert.notEqual(key, await viewpointKey('player:server:file1', { ...build, ...change }));
});

test('two accounts with the same remembered server copy cannot see or replace each other’s saved views', async () => {
  const desc = { type: 'shared', id: 'sorter' };
  const shared = { owner: 'builder', hash: 'same-revision', dim: 'minecraft:overworld' };
  const key = (api) => viewpointKey(viewpointScope(desc, 'server:example', api, shared, 'false:42:0'), build);
  const first = { inWorld: false, viewAccount: 'first' };
  const second = { inWorld: false, viewAccount: 'second' };
  const existing = 'litweb.views.1.621ef6ba17bb35ac67ce01e15b4d8ab6cc364fb9185b93ef1b6a90d08793927b';
  assert.equal(await key(first), existing);
  const storage = new Map([[existing, JSON.stringify([{ name: 'Sorter wiring', view }])]]);
  assert.deepEqual(savedViews(storage.get(await key(second)), build), []);
  storage.set(await key(second), JSON.stringify([{ name: 'Second floor', view }]));
  const elsewhere = { ...first, inWorld: true, me: { uuid: 'other-server-player' } };
  assert.deepEqual(savedViews(storage.get(await key(elsewhere)), build), [{ name: 'Sorter wiring', view }]);
  assert.equal(viewAccount({ inWorld: false }), null);
  assert.equal(viewAccount({ inWorld: false, player: 'stale' }), null);
});

test('malformed records do not poison other views or reach the camera', () => {
  for (const raw of [null, 'false', '{}', '{', '[42, null, {}, "view"]']) assert.deepEqual(savedViews(raw, build), []);
  const item = { name: 'Sorter wiring', view };
  for (const change of [
    { eye: view.target },
    { target: [9, null, 3] },
    { eye: [0, 1] },
    { zoom: Infinity },
    { zoom: -1 },
    { far: 0 },
    { halfHeight: 1e20 },
    { layerMode: 'toString' },
    { layerY: 6 },
    { layerChosen: 'false' },
    { step: -1 },
    { iso: 1 },
    { ghosts: 'true' },
    { terrain: 'unknown' },
    { filter: false },
    { blueprint: 1 },
  ]) {
    const bad = { ...view, ...change };
    assert.equal(validView(bad, build), false);
    const raw = JSON.stringify([{ name: '', view }, { ...item, view: bad }, item]);
    assert.deepEqual(savedViews(raw, build), [item]);
  }
});

test('Order cannot save before the worker resolves and checks the actual stage count on recall', () => {
  const loading = { ...state, data: { ...build, nonAir: 100 }, layerMode: 'order', step: 42 };
  assert.equal(validView(snapshot(camera, pivot, 1, loading), loading.data), false);
  const resolved = { ...loading.data, build: { values: [0] } };
  assert.equal(validView(snapshot(camera, pivot, 1, { ...loading, data: resolved }), resolved), false);
  const ordered = snapshot(camera, pivot, 1, { ...loading, step: 1, data: resolved });
  assert.equal(ordered.step, 1);
  assert.equal(ordered.stages, 1);
  assert.equal(validView(ordered, loading.data), true);
  assert.equal(validView(ordered, resolved), true);
  assert.equal(validView({ ...ordered, step: 42, stages: 42 }, resolved), false);
});

test('only a public accepted live share gets an unnamed, revision-bound fragment', () => {
  const url = new URL('http://127.0.0.1:8723/?pair=secret&server=private');
  const share = { id: 'a7d0c3a2-3333-4000-8000-00000000beef', updated: 42, access: 'everyone', answer: 'accepted' };
  const link = viewpointLink(share, url, { ...view, name: 'Sorter wiring', notes: 'private' }, build);
  assert.equal(link.split('#')[0], 'http://127.0.0.1:8723/?server=');
  assert.doesNotMatch(decodeURIComponent(link), /Sorter|private|secret|notes|name/);
  const pose =
    '{"eye":[7,6,12],"target":[1,2,4],"zoom":1,"halfHeight":1,"far":2000,"blueprint":false,' +
    '"layerMode":"below","layerY":3,"layerChosen":true,"step":0,"stages":0,"filter":"remaining",' +
    '"ghosts":false,"terrain":"off","spawn":true,"iso":0}';
  const payload = encodeURIComponent(`[42,0,[8,6,10],${pose}]`);
  assert.equal(link, `${url.origin}/?server=#/shared/${share.id}/view1/${payload}`);
  assert.deepEqual(linkedView(payload, share, build), view);
  const untouched = snapshot(camera, pivot, 1, { ...state, layerMode: 'all', layerY: 5, layerChosen: false });
  const initial = viewpointLink(share, url, untouched, build).split('/view1/')[1];
  assert.equal(linkedView(initial, share, build).layerChosen, false);
  const legacy = { ...untouched };
  delete legacy.layerChosen;
  const record = { name: 'Before layer selection', view: legacy };
  assert.deepEqual(savedViews(JSON.stringify([null, record]), build), [record]);
  const oldLink = encodeURIComponent(JSON.stringify([42, 0, build.size, legacy]));
  assert.deepEqual(linkedView(oldLink, share, build), legacy);
  assert.equal(linkedView(payload, { ...share, updated: 43 }, build), null);
  assert.equal(linkedView(payload, { ...share, captured: 101 }, build), null);
  const captured = { ...share, captured: 100 };
  const terrain = viewpointLink(captured, url, view, build).split('/view1/')[1];
  assert.deepEqual(linkedView(terrain, captured, build), view);
  assert.equal(linkedView(terrain, { ...captured, captured: 101 }, build), null);
  assert.equal(linkedView(payload, share, { ...build, size: [8, 9, 10] }), null);
  for (const bad of ['%ZZ', '0', '[]', '1'.repeat(3000)]) assert.equal(linkedView(bad, share, build), null);
  for (const change of [
    { access: 'private' },
    { access: 'players' },
    { answer: 'pending' },
    { answer: 'denied' },
    { id: 'file' },
  ])
    assert.equal(viewpointLink({ ...share, ...change }, url, view, build), null);
  assert.equal(viewpointLink(share, new URL('http://192.168.1.2:8723/'), view, build), null);
});
