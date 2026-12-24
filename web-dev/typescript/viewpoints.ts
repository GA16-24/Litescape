import { updateNear } from './clipping.js';

type Account = {
  viewAccount?: string;
  inWorld?: boolean;
  me?: { uuid: string } | null;
  player?: string;
  dim?: string;
};

type Build = {
  size: readonly number[];
  origin: readonly number[];
  inner?: readonly number[];
  palette: readonly ({ n: string; p?: string } | null)[];
  sec: { at: Int32Array<ArrayBuffer>; data: Uint16Array<ArrayBuffer> };
  entities?: readonly unknown[];
};

type Stages = { build?: { values: { length: number } } | null };
type Limits = Stages & { size: readonly number[]; nonAir: number; mats: readonly unknown[] };
type Visibility = {
  layerMode: 'all' | 'below' | 'single' | 'order';
  layerY: number;
  layerChosen?: boolean;
  step: number;
  stages?: number;
  filter: 'all' | 'remaining' | 'problems';
  ghosts: boolean;
  terrain: 'on' | 'off' | 'faded';
  spawn: boolean;
  iso: number;
};

type Point = [number, number, number];
type Pose = Visibility & {
  eye: Point;
  target: Point;
  blueprint: boolean;
  zoom: number;
  halfHeight: number;
  far: number;
};
type View = Pose & { stages: number };
type Candidate = Partial<Record<keyof View, unknown>> | null | undefined;
type Saved = { name: string; view: View };

type Vector = {
  clone(): Vector;
  toArray(): Point;
  fromArray(values: Point): void;
};
type Camera = {
  position: Vector;
  isOrthographicCamera?: boolean;
  getWorldPosition(out: Vector): Vector;
  zoom: number;
  far: number;
  near: number;
  updateProjectionMatrix(): void;
};
type Controls = {
  enableDamping: boolean;
  update(): void;
  object: { position: Vector };
  target: Vector;
  getDistance(): number;
};

type Revision = { updated: number; captured?: number | null };
type Share = Revision & { id: string; access: string; mine?: boolean; answer?: string };
type ShareInput = Share | null | undefined | (false & { access?: never });

const digest = async (bytes: ArrayBufferView<ArrayBuffer>) => {
  const result = await crypto.subtle.digest('SHA-256', bytes);
  return Array.from(new Uint8Array(result), (byte) => byte.toString(16).padStart(2, '0')).join('');
};

const fingerprint = (parts: readonly unknown[]) => digest(new TextEncoder().encode(JSON.stringify(parts)));

export function viewAccount(api: Account): string | null {
  return api.viewAccount || (api.inWorld && (api.me?.uuid || api.player)) || null;
}

export function viewpointScope(
  { type, id }: { type: string; id?: string },
  source: string,
  api: Account,
  shared: { dim: string; owner: string; hash: string } | false | undefined | null,
  revision: string | null,
): string {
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

export async function viewpointKey(
  scope: string,
  { size, origin, inner, palette, sec, entities }: Build,
): Promise<string> {
  const chunks = [];
  for (const array of [sec.at, sec.data]) {
    const stride = (8 * 1024 * 1024) / array.BYTES_PER_ELEMENT;
    for (let start = 0; start < array.length; start += stride)
      chunks.push(await digest(array.subarray(start, start + stride)));
  }
  const states = palette.map((block) => block && [block.n, block.p]);
  return `litweb.views.1.${await fingerprint([scope, size, origin, inner, states, chunks, entities])}`;
}

function visibility(state: Visibility, stages = state.stages): Visibility {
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

export function snapshot(
  camera: Camera,
  target: Vector,
  halfHeight: number,
  state: Visibility & { data?: Stages | null },
): Pose {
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

export function stopGlide(controls: Pick<Controls, 'enableDamping' | 'update'>): void {
  const previous = controls.enableDamping;
  controls.enableDamping = false;
  controls.update();
  controls.enableDamping = previous;
}

export function restoreCamera<P extends Camera, O extends Camera>(
  view: Pose,
  controls: Controls,
  persp: P,
  ortho: O,
): P | O {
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

const inRange = (number: unknown, low: number, high: number): boolean =>
  Number.isFinite(number) && (number as number) >= low && (number as number) <= high;
const point = (values: unknown): values is Point =>
  Array.isArray(values) && values.length === 3 && values.every((value) => inRange(value, -1e10, 1e10));

export function validView(view: Candidate, data: Limits): boolean {
  return (
    view != null &&
    point(view.eye) &&
    point(view.target) &&
    Math.hypot(...view.eye.map((value, axis) => value - (view.target as Point)[axis])) > 1e-6 &&
    typeof view.blueprint === 'boolean' &&
    inRange(view.zoom, 1e-6, 1e6) &&
    (view.blueprint || view.zoom === 1) &&
    inRange(view.halfHeight, 0.01, 1e10) &&
    inRange(view.far, 1, 1e12) &&
    (['all', 'below', 'single', 'order'] as unknown[]).includes(view.layerMode) &&
    Number.isInteger(view.layerY) &&
    inRange(view.layerY, 0, data.size[1] - 1) &&
    (view.layerChosen === undefined || typeof view.layerChosen === 'boolean') &&
    Number.isInteger(view.step) &&
    Number.isInteger(view.stages) &&
    inRange(view.step, 0, view.stages as number) &&
    (view.layerMode === 'order'
      ? (view.stages as number) <= data.nonAir && (!data.build || view.stages === data.build.values.length)
      : view.stages === 0) &&
    (['all', 'remaining', 'problems'] as unknown[]).includes(view.filter) &&
    typeof view.ghosts === 'boolean' &&
    (['on', 'off', 'faded'] as unknown[]).includes(view.terrain) &&
    typeof view.spawn === 'boolean' &&
    Number.isInteger(view.iso) &&
    inRange(view.iso, -1, data.mats.length - 1)
  );
}

export function savedViews(raw: string | null | undefined, data: Limits): Saved[] {
  try {
    const list: unknown = JSON.parse(raw as string);
    if (Array.isArray(list))
      return list.filter(
        (item: { name?: unknown; view?: Candidate } | null) =>
          typeof item?.name === 'string' && item.name.trim() && item.name.length <= 64 && validView(item.view, data),
      ) as Saved[];
  } catch {}
  return [];
}

export function shareable(share: ShareInput, location: Pick<Location, 'hostname'>): boolean {
  return (
    share?.access === 'everyone' &&
    (share.mine || share.answer === 'accepted') &&
    /^[a-f0-9-]{36}$/i.test(share.id) &&
    Number.isSafeInteger(share.updated) &&
    Number.isSafeInteger(share.captured ?? 0) &&
    ['localhost', '127.0.0.1'].includes(location.hostname)
  );
}

export function viewpointLink(
  share: ShareInput,
  location: Pick<Location, 'hostname' | 'origin'>,
  view: Pose,
  data: Limits,
): string | null {
  if (!shareable(share, location) || !validView(view, data)) return null;
  const { eye, target, zoom, halfHeight, far, blueprint } = view;
  const pose = { eye, target, zoom, halfHeight, far, blueprint, ...visibility(view) };
  const payload = encodeURIComponent(
    JSON.stringify([(share as Share).updated, (share as Share).captured ?? 0, data.size, pose]),
  );
  return `${location.origin}/?server=#/shared/${(share as Share).id}/view1/${payload}`;
}

export function linkedView(payload: string | null | undefined, share: Revision, data: Limits): View | null {
  if (!payload || payload.length > 2048) return null;
  try {
    const [updated, captured, size, view]: [unknown, unknown, unknown, Candidate] = JSON.parse(
      decodeURIComponent(payload),
    );
    if (
      updated === share.updated &&
      captured === (share.captured ?? 0) &&
      JSON.stringify(size) === JSON.stringify(data.size) &&
      validView(view, data)
    )
      return view as View;
  } catch {}
  return null;
}
