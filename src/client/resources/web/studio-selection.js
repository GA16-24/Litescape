import { eachBlock, slotXYZ } from './sections.js';

const triple = (p) => Array.isArray(p) && p.length === 3 && [0, 1, 2].every((i) => Number.isSafeInteger(p[i]));

/** Inclusive corners in the local scene. Reject stale points instead of clipping into another file. */
export function selectionBox(a, b, size) {
  if (!triple(a) || !triple(b) || !triple(size)) return null;
  const min = a.map((v, i) => Math.min(v, b[i]));
  const max = a.map((v, i) => Math.max(v, b[i]));
  if (min.some((v, i) => v < 0 || max[i] >= size[i])) return null;
  return { kind: 'box', min, max };
}

export function checkedScope(scope, size) {
  if (scope?.kind === 'all') return scope;
  return scope?.kind === 'box' ? selectionBox(scope.min, scope.max, size) : null;
}

// The requested range changes immediately. Visibility can still describe the previous mesh.
export function canErase(scope, matches, [low, high]) {
  if (scope?.kind !== 'box' || matches?.count !== 1 || matches.hidden) return false;
  const y = scope.min[1];
  return low <= y && y <= high && scope.min.every((v, i) => v === scope.max[i]);
}

/** Clip the walk to occupied sections, even when the corners span a large empty volume. */
export function eachSelected(sec, scope, visit) {
  if (scope.kind === 'all') {
    eachBlock(sec, (_, p, k) => visit(p, k));
    return;
  }
  const [x0, y0, z0] = scope.min;
  const [x1, y1, z1] = scope.max;
  for (let sy = y0; sy <= y1; sy = (sy | 15) + 1)
    for (let sz = z0; sz <= z1; sz = (sz | 15) + 1)
      for (let sx = x0; sx <= x1; sx = (sx | 15) + 1) {
        const start = slotXYZ(sec, sx, sy, sz);
        if (start < 0) continue;
        const width = Math.min(sx | 15, x1) - sx + 1;
        for (let y = sy; y <= Math.min(sy | 15, y1); y++)
          for (let z = sz; z <= Math.min(sz | 15, z1); z++) {
            const row = start + (y - sy) * 256 + (z - sz) * 16;
            for (let k = row; k < row + width; k++) if (sec.data[k]) visit(sec.data[k], k, sx + k - row, y, z);
          }
      }
}
