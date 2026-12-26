import { blockXYZ, eachBlock, grid } from './sections.js';

type Properties = Readonly<Record<string, string>>;
type State = { id: string; properties: Properties };
type Input = {
  blocks: Parameters<typeof eachBlock>[0];
  palette: readonly { id?: string; Name?: string; properties?: Properties; Properties?: Properties }[];
  origin: readonly [number, number, number] | null;
  palettes?: number;
  incomplete?: boolean;
};
type Kind = 'added' | 'removed' | 'changed' | 'state';
type Change = { x: number; y: number; z: number; kind: Kind; before: State | null; after: State | null };
type Reason = 'origin' | 'multiple-palettes' | 'incomplete' | 'unknown-state';
const PAGE = 10_000;

const record = (v: Properties) =>
  v !== null &&
  typeof v === 'object' &&
  (Object.getPrototypeOf(v) === Object.prototype || Object.getPrototypeOf(v) === null);

// Match fileview's empty cells. Compare saved states directly, before any approximation for display.
function normalize(entry: Input['palette'][number], states: Map<string, State>) {
  const name = entry?.id ?? entry?.Name;
  if (entry?.id !== undefined && entry.Name !== undefined && entry.id !== entry.Name) return undefined;
  if (typeof name !== 'string' || !/^(?:[a-z0-9_.-]+:)?[a-z0-9_./-]+$/.test(name)) return undefined;
  const id = name.includes(':') ? name : `minecraft:${name}`;
  const props = entry.properties ?? entry.Properties ?? {};
  if (entry.properties === null || entry.Properties === null) return undefined;
  if (!record(props)) return undefined;
  const keys = Object.keys(props).sort();
  const other = entry.Properties;
  if (
    entry.properties !== undefined &&
    other !== undefined &&
    (!record(other) ||
      Object.keys(other).length !== keys.length ||
      keys.some((k) => !Object.hasOwn(other, k) || other[k] !== props[k]))
  )
    return undefined;
  if (/^minecraft:((cave_|void_)?air|structure_void)$/.test(id)) return keys.length ? undefined : null;
  const reserved = /[[\],=]/;
  if (keys.some((k) => !k || reserved.test(k) || typeof props[k] !== 'string' || !props[k] || reserved.test(props[k])))
    return undefined;
  const properties = Object.fromEntries(keys.map((k) => [k, props[k]]));
  const key = JSON.stringify([id, properties]);
  if (!states.has(key)) states.set(key, { id, properties });
  return states.get(key);
}

function validBlocks(b: Input['blocks']) {
  if (!Array.isArray(b?.size) || b.size.length !== 3 || !b.size.every((n) => Number.isInteger(n) && n > 0))
    return false;
  const [x, y, z] = grid(b.size);
  if (
    !(b.at instanceof Int32Array) ||
    b.at.length !== x * y * z ||
    b.at.length > 2 ** 20 ||
    !(b.data instanceof Uint16Array) ||
    !Number.isInteger(b.used) ||
    b.used < 0 ||
    b.used > 65536 ||
    b.used * 4096 > b.data.length
  )
    return false;
  const seen = new Uint8Array(b.used);
  let count = 0;
  for (const s of b.at) {
    if (s === -1) continue;
    if (s < 0 || s >= b.used || seen[s]) return false;
    seen[s] = 1;
    count++;
  }
  return count === b.used;
}

/**
 * Compare parsed block states, excluding entities, block entity data and placement transforms.
 * origin is the saved XYZ of cell zero. Totals span all pages. Only complete results can establish equality.
 */
export function compareSchematics(before: Input, after: Input, { limit = PAGE, offset = 0 } = {}) {
  const totals = { added: 0, removed: 0, changed: 0, state: 0 };
  const changes: Change[] = [];
  const reasons = new Set<Reason>();
  const states = new Map<string, State>();
  function prepare(input: Input) {
    const origin = input?.origin;
    if (
      !Array.isArray(origin) ||
      origin.length !== 3 ||
      !Array.from(origin).every((n) => Number.isInteger(n) && Math.abs(n) <= 2 ** 32)
    ) {
      reasons.add('origin');
      return;
    }
    if (input.palettes !== undefined && input.palettes !== 1) reasons.add('multiple-palettes');
    if (input.incomplete || !validBlocks(input.blocks)) reasons.add('incomplete');
    if (!Array.isArray(input.palette) || input.palette.length > 32768) {
      reasons.add('unknown-state');
      return;
    }
    const palette = input.palette.map((entry) => normalize(entry, states));
    if (palette[0] !== null) reasons.add('unknown-state');
    const [ox, oy, oz] = origin;
    const blocks = input.blocks;
    function at(x: number, y: number, z: number) {
      x -= ox;
      y -= oy;
      z -= oz;
      const [sx, sy, sz] = blocks.size;
      if (x < 0 || x >= sx || y < 0 || y >= sy || z < 0 || z >= sz) return null;
      return palette[blockXYZ(blocks, x, y, z)];
    }
    return { blocks, palette, ox, oy, oz, at };
  }
  const a = prepare(before);
  const b = prepare(after);
  const start = Number.isSafeInteger(offset) && offset >= 0 ? offset : 0;
  const take = Number.isSafeInteger(limit) ? Math.max(0, Math.min(PAGE, limit)) : PAGE;
  let total = 0;
  function visit(side: NonNullable<typeof a>, other: NonNullable<typeof a>, additions: boolean) {
    eachBlock(side.blocks, (_i, p, _slot, x, y, z) => {
      const state = side.palette[p];
      if (state === null) return;
      x += side.ox;
      y += side.oy;
      z += side.oz;
      const opposite = other.at(x, y, z);
      if (state === undefined || opposite === undefined) {
        reasons.add('unknown-state');
        return;
      }
      if (state === opposite || (additions && opposite)) return;
      const kind = additions ? 'added' : !opposite ? 'removed' : state.id !== opposite.id ? 'changed' : 'state';
      totals[kind]++;
      if (total++ >= start && changes.length < take)
        changes.push({ x, y, z, kind, before: additions ? null : state, after: additions ? state : opposite });
    });
  }
  // Existing blocks in section order, then additions in the other file's section order. Never scan the gap.
  if (a && b && !reasons.size) {
    visit(a, b, false);
    visit(b, a, true);
  }
  return {
    version: 1 as const,
    complete: !reasons.size,
    reasons: [...reasons],
    totals,
    changes,
    truncated: total > start + changes.length,
  };
}
