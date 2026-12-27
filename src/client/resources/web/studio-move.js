import { blockAt, eachBlock, packed, set } from './sections.js';
import { checkedScope, eachSelected, selectionBox } from './studio-selection.js';

const limit = 1_048_576;
const large = 'This selection would change too many blocks.';

// History records scene indices, not section slots. The destination may be the first
// occupied block in a section, so the new section index must belong to the draft alone.
export function translate(sec, { indices, delta }, forward) {
  const next = { ...packed(sec), at: sec.at.slice(), max: 65536 };
  const [sx, , sz] = sec.size;
  function write(i, value) {
    set(next, i % sx, Math.floor(i / (sx * sz)), Math.floor(i / sx) % sz, value);
  }
  for (const i of indices) write(forward ? i : i + delta, 0);
  for (const i of indices) write(forward ? i + delta : i, blockAt(sec, forward ? i : i + delta));
  return next.data.length === next.used * 4096 ? next : packed(next);
}

export function planMove(sec, box, offset) {
  const scope = checkedScope(box, sec.size);
  if (
    scope?.kind !== 'box' ||
    !Array.isArray(offset) ||
    offset.length !== 3 ||
    ![0, 1, 2].every((i) => Number.isSafeInteger(offset[i])) ||
    !offset.some(Boolean)
  )
    throw Error('Enter a nonzero offset in whole blocks.');
  const shift = (point) => point.map((v, i) => v + offset[i]);
  const destination = selectionBox(shift(scope.min), shift(scope.max), sec.size);
  if (!destination) throw Error('A block would leave the saved area.');
  const [sx, , sz] = sec.size;
  const delta = (offset[1] * sz + offset[2]) * sx + offset[0];
  const indices = [];
  eachSelected(sec, scope, (_p, _slot, x, y, z) => {
    if (indices.length >= limit) throw Error(large);
    const i = (y * sz + z) * sx + x;
    if (blockAt(sec, i + delta) && shift([x, y, z]).some((v, k) => v < scope.min[k] || v > scope.max[k]))
      throw Error('Another block is in the way.');
    indices.push(i);
  });
  if (!indices.length) throw Error('Select a block');
  return { indices: Uint32Array.from(indices), delta, offset: offset.slice(), destination };
}

// A move can change positions without changing a single palette count. Compare
// occupied cells on both sides so vacated positions and new sections are included.
export function movedChanges(raw, state, sec, collect = false) {
  const rows = new Map();
  const cells = [];
  let total = 0;
  function visit(i, from, to) {
    const a = raw.palette[from],
      b = state.palette[to];
    if (a.n === b.n && (a.p || '') === (b.p || '')) return;
    if (++total > limit) throw Error(large);
    const key = from * 65536 + to;
    if (!rows.has(key)) {
      const indices = collect ? [] : undefined;
      if (indices) cells.push([from, b.n, b.p || '', indices]);
      rows.set(key, { from: a.n, to: b.n, before: a.p, after: b.p, count: 0, stored: 0, indices });
    }
    const row = rows.get(key);
    row.count++;
    row.stored++;
    row.indices?.push(i);
  }
  eachBlock(raw.sec, (i, from) => visit(i, from, blockAt(sec, i)));
  eachBlock(sec, (i, to) => {
    if (!blockAt(raw.sec, i)) visit(i, 0, to);
  });
  return { total, stored: total, changes: [...rows.values()], cells };
}

// The server independently carries the original states. Only positions where
// the creator also replaced a material may differ from that replay.
export function moveRequest(raw, state, sec) {
  const steps = [];
  const targets = new Set();
  for (let node = state.shifts; node; node = node.previous) {
    if (node.step.erase) {
      steps.push(node.step.erase.slice());
      continue;
    }
    const { offset, indices, delta } = node.step;
    steps.push([offset.slice(), Array.from(indices)]);
    for (const i of indices) targets.add(i + delta);
  }
  const paint = [];
  for (const i of targets) {
    const p = blockAt(sec, i);
    if (!p) continue;
    const a = raw.palette[state.origin[p]],
      b = state.palette[p];
    if (a.n !== b.n || (a.p || '') !== (b.p || '')) paint.push(i);
  }
  return { steps: steps.reverse(), paint };
}
