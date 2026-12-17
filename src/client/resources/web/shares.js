// Which of your shares a new share folds into, mirroring the server's rule in LitWeb.upload, and which shares the list groups.

// Either corner can come first (a rotated or mirrored sub-region), as Volume.union allows.
const union = (boxes) =>
  [0, 1, 2, 3, 4, 5].map((i) => (i < 3 ? Math.min : Math.max)(...boxes.flatMap((b) => [b[i % 3], b[(i % 3) + 3]])));

/**
 * The shares among `shares` (already only yours, in this dimension, not this placement's own) that a share of
 * `boxes` ([x0, y0, z0, x1, y1, z1], inclusive) would merge with: those it overlaps, then those the joint box reaches.
 */
export function mergesWith(boxes, shares) {
  let box = union(boxes);
  const over = [];
  for (let grew = true; grew; ) {
    grew = false;
    for (const s of shares) {
      const b = [...s.origin, ...s.origin.map((v, i) => v + s.size[i] - 1)];
      if (over.includes(s) || [0, 1, 2].some((i) => b[i] > box[i + 3] || b[i + 3] < box[i])) continue;
      over.push(s);
      box = union([box, b]);
      grew = true;
    }
  }
  return over;
}

/** Shares of the same build at the same spot get the same key; the server's hash covers the blocks. */
export const groupKey = (s) => (s.hash ? `${s.dim} ${s.origin} ${s.size} ${s.hash}` : `id ${s.id}`);

/** `shares` in groups of the same build at the same spot, each group where its first share was. Display only. */
export function groupShares(shares) {
  const groups = new Map();
  for (const s of shares) groups.set(groupKey(s), [...(groups.get(groupKey(s)) || []), s]);
  return [...groups.values()];
}

export const suggestionCount = (shares) => shares.reduce((n, s) => n + (s.suggestions?.length || 0), 0);

/** Only a visible request takes the current marker from its group. */
export function requestRows(pending, open, desc) {
  const total = pending.length;
  const first = total > 4 ? 3 : total;
  const visible = open || first === total ? pending : pending.slice(0, first);
  const current = desc?.type === 'shared' && visible.some((s) => s.id === desc.id);
  return { total, first, visible, open, current };
}

/** The share a group's row opens: yours, else the oldest you accepted, else the oldest. */
export function primary(group, answerOf = (s) => s.answer) {
  const rank = (s) => (s.mine ? 0 : answerOf(s) === 'accepted' ? 1 : 2);
  return [...group].sort((a, b) => rank(a) - rank(b) || a.updated - b.updated || (a.id < b.id ? -1 : 1))[0];
}

/** A group's shares by owner, yours first. */
export const byOwner = (group) =>
  [...group].sort((a, b) => !!b.mine - !!a.mine || a.ownerName.localeCompare(b.ownerName) || (a.id < b.id ? -1 : 1));

/** Two names, then "+n" for the rest. */
export const ownerLabel = (names) =>
  names.length > 2 ? `${names.slice(0, 2).join(', ')} +${names.length - 2}` : names.join(', ');

/**
 * Where an edited note on a block is in `list` now, or -1 if someone removed it: other people may have added, removed or
 * changed notes since the edit began. `was` is its text back then.
 */
export function editedPin(list, { at, was }) {
  const here = (p) => String(p.at) === String(at);
  const k = list.findIndex((p) => here(p) && p.text === was);
  return k >= 0 ? k : list.findIndex(here);
}
