import { updateNear } from './clipping.js';

const digest = async (bytes) => {
  const result = await crypto.subtle.digest('SHA-256', bytes);
  return Array.from(new Uint8Array(result), (byte) => byte.toString(16).padStart(2, '0')).join('');
};

const fingerprint = (parts) => digest(new TextEncoder().encode(JSON.stringify(parts)));

export function viewAccount(api) {
  return api.viewAccount || (api.inWorld && (api.me?.uuid || api.player)) || null;
}

export function viewpointScope({ type, id }, source, api, shared, revision) {
  return JSON.stringify([
    type,
    id,
    source,
    viewAccount(api),
    shared ? shared.dim : type !== 'file' && api.dim,
    shared && [shared.owner, shared.hash],
    revision,
  ]);
}

export async function viewpointKey(scope, { size, origin, inner, palette, sec, entities }) {
  const chunks = [];
  for (const array of [sec.at, sec.data]) {
    const stride = (8 * 1024 * 1024) / array.BYTES_PER_ELEMENT;
    for (let start = 0; start < array.length; start += stride)
      chunks.push(await digest(array.subarray(start, start + stride)));
  }
  const states = palette.map((block) => block && [block.n, block.p]);
  return `litweb.views.1.${await fingerprint([scope, size, origin, inner, states, chunks, entities])}`;
}

function visibility(state, stages = state.stages) {
  const { layerMode, layerY, layerChosen, step, filter, ghosts, terrain, spawn, iso } = state;
  const order = layerMode === 'order';
  return {
    layerMode,
    layerY,
    layerChosen,
    step: order ? step : 0,
    stages: order ? stages : 0,
    filter,
    ghosts,
    terrain,
    spawn,
    iso,
  };
}

export function snapshot(camera, target, halfHeight, state) {
  return {
    eye: camera.getWorldPosition(camera.position.clone()).toArray(),
    target: target.toArray(),
    blueprint: camera.isOrthographicCamera === true,
    zoom: camera.zoom,
    halfHeight,
    far: camera.far,
    ...visibility(state, state.data?.build?.values.length),
  };
}

export function stopGlide(controls) {
  const previous = controls.enableDamping;
  controls.enableDamping = false;
  controls.update();
  controls.enableDamping = previous;
}

export function restoreCamera(view, controls, persp, ortho) {
  stopGlide(controls);
  const camera = view.blueprint ? ortho : persp;
  controls.object = camera;
  camera.position.fromArray(view.eye);
  controls.target.fromArray(view.target);
  camera.zoom = view.zoom;
  persp.far = ortho.far = view.far;
  if (!view.blueprint) updateNear(persp, controls.getDistance());
  ortho.near = -view.far;
  return camera;
}

const inRange = (number, low, high) => Number.isFinite(number) && number >= low && number <= high;
const point = (values) =>
  Array.isArray(values) && values.length === 3 && values.every((value) => inRange(value, -1e10, 1e10));

export function validView(view, data) {
  return (
    view != null &&
    point(view.eye) &&
    point(view.target) &&
    Math.hypot(...view.eye.map((value, axis) => value - view.target[axis])) > 1e-6 &&
    typeof view.blueprint === 'boolean' &&
    inRange(view.zoom, 1e-6, 1e6) &&
    (view.blueprint || view.zoom === 1) &&
    inRange(view.halfHeight, 0.01, 1e10) &&
    inRange(view.far, 1, 1e12) &&
    ['all', 'below', 'single', 'order'].includes(view.layerMode) &&
    Number.isInteger(view.layerY) &&
    inRange(view.layerY, 0, data.size[1] - 1) &&
    (view.layerChosen === undefined || typeof view.layerChosen === 'boolean') &&
    Number.isInteger(view.step) &&
    Number.isInteger(view.stages) &&
    inRange(view.step, 0, view.stages) &&
    (view.layerMode === 'order'
      ? view.stages <= data.nonAir && (!data.build || view.stages === data.build.values.length)
      : view.stages === 0) &&
    ['all', 'remaining', 'problems'].includes(view.filter) &&
    typeof view.ghosts === 'boolean' &&
    ['on', 'off', 'faded'].includes(view.terrain) &&
    typeof view.spawn === 'boolean' &&
    Number.isInteger(view.iso) &&
    inRange(view.iso, -1, data.mats.length - 1)
  );
}

export function savedViews(raw, data) {
  try {
    const list = JSON.parse(raw);
    if (Array.isArray(list))
      return list.filter(
        (item) =>
          typeof item?.name === 'string' && item.name.trim() && item.name.length <= 64 && validView(item.view, data),
      );
  } catch {}
  return [];
}

export function shareable(share, location) {
  return (
    share?.access === 'everyone' &&
    (share.mine || share.answer === 'accepted') &&
    /^[a-f0-9-]{36}$/i.test(share.id) &&
    Number.isSafeInteger(share.updated) &&
    Number.isSafeInteger(share.captured ?? 0) &&
    ['localhost', '127.0.0.1'].includes(location.hostname)
  );
}

export function viewpointLink(share, location, view, data) {
  if (!shareable(share, location) || !validView(view, data)) return null;
  const { eye, target, zoom, halfHeight, far, blueprint } = view;
  const pose = { eye, target, zoom, halfHeight, far, blueprint, ...visibility(view) };
  const payload = encodeURIComponent(JSON.stringify([share.updated, share.captured ?? 0, data.size, pose]));
  return `${location.origin}/?server=#/shared/${share.id}/view1/${payload}`;
}

export function linkedView(payload, share, data) {
  if (!payload || payload.length > 2048) return null;
  try {
    const [updated, captured, size, view] = JSON.parse(decodeURIComponent(payload));
    if (
      updated === share.updated &&
      captured === (share.captured ?? 0) &&
      JSON.stringify(size) === JSON.stringify(data.size) &&
      validView(view, data)
    )
      return view;
  } catch {}
  return null;
}
