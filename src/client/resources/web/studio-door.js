import { blockXYZ, slotXYZ } from './sections.js';

export const selectBothHalves = 'Select both halves of the door to replace it.';

// An upright pair can cross only the bottom or top face of the inclusive selection.
export function checkDoorSelection(sec, palette, from, { min, max }) {
  if (!from.startsWith('minecraft:') || !from.endsWith('_door')) return;
  const mate = palette.map((e) =>
    e?.n === from && /(^|,)half=lower(,|$)/.test(e.p) ? e.p.replace('half=lower', 'half=upper') : null,
  );
  for (const y of [min[1] - 1, max[1]]) {
    if (y < 0 || y + 1 >= sec.size[1]) continue;
    for (let z = min[2]; z <= max[2]; z++) {
      for (let x = min[0]; x <= max[0]; x++) {
        const slot = slotXYZ(sec, x, y, z);
        if (slot < 0) {
          x |= 15;
          continue;
        }
        const expected = mate[sec.data[slot]];
        if (!expected) continue;
        const upper = palette[blockXYZ(sec, x, y + 1, z)];
        if (upper?.n === from && upper.p === expected) throw Error(selectBothHalves);
      }
    }
  }
}
