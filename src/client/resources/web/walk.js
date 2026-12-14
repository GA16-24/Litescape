// The problem walk: Next and Previous through blocks that are placed but wrong. Missing blocks stay with the
// Remaining filter and Order mode. A view index runs x, then z, then y, so index order is bottom layer first, then
// row by row: the walk keeps that order however the status changes.

import { nameOf } from './names.js';

/** Placed correctly, or with a block the build accepts in its place. */
export const built = (s) => s === 1 || s === 7;

export function stateShortfalls(status, packed) {
  if (!packed?.length) return null;
  const byCell = new Uint8Array(status.length);
  let next = 0;
  for (let i = 0; i < status.length; i++) if (status[i] === 4) byCell[i] = packed[next++];
  return next === packed.length ? byCell : null;
}

export function placedItems(status, amount, shortfall) {
  if (built(status) || status === 6 || status === 8) return amount;
  if (status === 4 && shortfall != null) return Math.max(0, amount - shortfall);
  return 0;
}

/** Wrong block, wrong orientation or state, wrong redstone setting, wrong contents: the statuses the Problems filter shows. */
export const isProblem = (s) => s === 3 || s === 4 || s === 6 || s === 8;

/** View indices of the problem blocks in `status`, lowest first. */
export function problems(status) {
  let n = 0;
  for (let i = 0; i < status.length; i++) n += isProblem(status[i]);
  const out = new Uint32Array(n);
  for (let i = 0, k = 0; k < n; i++) if (isProblem(status[i])) out[k++] = i;
  return out;
}

/** The position of the first problem at or after view index `i`; `list.length` when none is. */
export function seek(list, i) {
  let lo = 0,
    hi = list.length;
  while (lo < hi) {
    const mid = (lo + hi) >>> 1;
    if (list[mid] < i) lo = mid + 1;
    else hi = mid;
  }
  return lo;
}

/**
 * The view index Next (`dir` 1) or Previous (-1) goes to from `cur`, the block the walk is on (-1 before it starts).
 * A fixed `cur` has dropped out of `list`, so Next goes to the one after where it was. Wraps; -1 when none is left.
 */
export function stepFrom(list, cur, dir) {
  const n = list.length;
  if (!n) return -1;
  if (cur < 0) return list[dir > 0 ? 0 : n - 1];
  const k = seek(list, cur);
  const j = dir > 0 ? (list[k] === cur ? k + 1 : k) : k - 1;
  return list[(j + n) % n];
}

/**
 * A container's differences as lines for its card. Rows are [slot, missing, own name or "", icon, id] (slot -1 where only
 * totals count, missing below 0 for extra items) or [slot, ±1] for a crafter slot that should be locked or unlocked.
 */
export function contentsLines(rows, t) {
  return rows.map(([slot, n, name, , id]) => {
    const at = { slot: slot + 1, n: Math.abs(n), item: name || (id && nameOf(id)) };
    if (name === undefined) return t(n > 0 ? 'Lock slot {slot}' : 'Unlock slot {slot}', at);
    if (slot < 0) return t(n > 0 ? 'Missing {n} {item}' : 'Extra {n} {item}', at);
    return t(n > 0 ? 'Missing {n} {item} in slot {slot}' : 'Extra {n} {item} in slot {slot}', at);
  });
}
