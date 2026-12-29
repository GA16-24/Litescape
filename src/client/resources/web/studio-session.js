import { blockAt, counts, eachBlock, packed, slot } from './sections.js';
import { checkDoorSelection } from './studio-door.js';
import { movedChanges, moveRequest, planMove, translate } from './studio-move.js';
import { checkedScope, eachSelected } from './studio-selection.js';
import { applySwaps, keepsData } from './swap.js';

const empty = Object.freeze([]);
const emptyBlock = /^(minecraft:)?((cave_|void_)?air|structure_void)$/;
const tooMany = 'This selection would change too many blocks.';

/** Split palette entries keep their original index through later whole-build swaps and merges. */
function summary(raw, { palette, origin, count, spatial }) {
  const states = [];
  const changes = new Map();
  const storedCounts = spatial ? count : (raw.storedCounts ?? count);
  let total = 0;
  let stored = 0;
  palette.forEach((to, i) => {
    const from = raw.palette[origin[i]];
    if (!storedCounts[i] || from === to || (from.n === to.n && (from.p || '') === (to.p || ''))) return;
    states.push(Object.freeze([i, to.n, to.p || '']));
    const pair = { from: from.n, to: to.n };
    if (from.n === to.n) {
      pair.before = from.p || '';
      pair.after = to.p || '';
    }
    const key = JSON.stringify(pair);
    if (!changes.has(key)) changes.set(key, { ...pair, count: 0, stored: 0 });
    const row = changes.get(key);
    row.count += count[i];
    row.stored += storedCounts[i];
    total += count[i];
    stored += storedCounts[i];
  });
  if (spatial && total > 1_048_576) throw Error(tooMany);
  return {
    total,
    stored,
    states: Object.freeze(states),
    changes: Object.freeze([...changes.values()].map(Object.freeze)),
  };
}

// Replaying a branch from raw can allocate sections in a different order.
// Both replacements and moves must therefore remember scene positions.
function remap(sec, moves, forward) {
  if (!moves.length) return sec;
  if (moves[0].indices) return translate(sec, moves[0], forward);
  const next = packed(sec);
  for (const { before, after, positions } of moves) {
    const p = forward ? after : before;
    for (const i of positions) next.data[slot(next, i)] = p;
  }
  return next;
}

function cellGroups(sec, { origin, net }) {
  const rows = new Map();
  const indices = [];
  for (const [i, name, props] of net.states) {
    const key = JSON.stringify([origin[i], name, props]);
    if (!rows.has(key)) rows.set(key, [origin[i], name, props, []]);
    indices[i] = rows.get(key)[3];
  }
  eachBlock(sec, (index, p) => indices[p]?.push(index));
  return [...rows.values()];
}

/** One session per file read. A save belongs to both this session and its edit revision. */
export function studioSession(raw) {
  const count = Array.from(counts(raw.sec, raw.palette.length));
  const overlap = raw.storedCounts?.some((n, i) => n !== count[i] && !emptyBlock.test(raw.palette[i]?.n));
  const initial = {
    palette: raw.palette,
    tex: raw.tex,
    count,
    origin: count.map((_, i) => i),
    spatial: false,
    net: { total: 0, stored: 0, states: empty, changes: empty },
  };
  let draft = initial;
  let sec = raw.sec;
  let history = [];
  let cursor = 0;
  let revision = 0;
  let comparing = false;
  let pending;

  function view(state, sections) {
    // prepare() assigns material indices and show() appends textures.
    return {
      ...raw,
      sec: sections,
      palette: state.palette.map((e) => e && { ...e }),
      tex: state.tex.slice(),
      swapped: state.net.total,
    };
  }

  function step(forward) {
    pending = undefined;
    const edit = history[forward ? cursor : cursor - 1];
    if (comparing || !edit) return false;
    const next = forward ? edit.after : edit.before;
    if (!next.spatial) sec = raw.sec;
    else if (!forward && draft === initial) {
      // Undoing a full reversal needs the splits that were discarded when the draft became clean.
      let start = cursor - 1;
      while (start && history[start - 1].after.spatial) start--;
      sec = raw.sec;
      for (let i = start; i < cursor - 1; i++) sec = remap(sec, history[i].moves, true);
    } else sec = remap(sec, edit.moves, forward);
    draft = next;
    cursor += forward ? 1 : -1;
    revision++;
    return true;
  }

  function plan(from, to, blocks, scope) {
    pending = undefined;
    scope = checkedScope(scope, raw.sec.size);
    if (!scope || comparing || !from || from === to || !blocks.get(to)) return null;
    const box = scope.kind === 'box';
    if (box && overlap) throw Error('This file has overlapping regions.');
    const swapped = { palette: draft.palette, tex: draft.tex, terrainFrom: raw.terrainFrom };
    const [indices] = applySwaps(swapped, [{ from, to }], blocks);
    const available = draft.spatial ? draft.count : (raw.storedCounts ?? draft.count);
    const selected = box ? new Uint32Array(draft.palette.length) : available;
    if (box) eachSelected(sec, scope, (p) => selected[p]++);
    const next = { ...draft, palette: draft.palette.slice(), tex: swapped.tex, spatial: box || draft.spatial };
    const moves = [];
    const targets = new Map();
    const key = (i, e) => `${draft.origin[i]}:${e.p || ''}`;
    let matches = 0;
    if (box) {
      next.count = draft.count.slice();
      next.origin = draft.origin.slice();
      draft.palette.forEach((e, i) => {
        if (e?.n === to) targets.set(key(i, e), i);
      });
    }
    for (const i of indices) {
      if (!selected[i]) continue;
      const before = draft.palette[i],
        after = swapped.palette[i];
      if (after.air || after.n !== to) return null;
      if (before.be && !keepsData(from, before.be, to, after.be))
        throw Error('This replacement could lose block data.');
      matches += box ? selected[i] : draft.count[i];
      if (!box || selected[i] === draft.count[i]) {
        next.palette[i] = after;
        continue;
      }
      const state = key(i, after);
      let target = targets.get(state);
      if (target === undefined) {
        if (next.palette.length >= 65_536) throw Error(tooMany);
        target = next.palette.push(after) - 1;
        targets.set(state, target);
        next.origin.push(draft.origin[i]);
        next.count.push(0);
      }
      next.count[i] -= selected[i];
      next.count[target] += selected[i];
      moves.push({ before: i, after: target });
    }
    if (!matches) return null;
    if (box) checkDoorSelection(sec, draft.palette, from, scope);
    if (!draft.shifts) {
      next.net = summary(raw, next);
      if (!next.net.stored) moves.length = 0;
    }
    if (moves.length) {
      const byIndex = [];
      for (const move of moves) {
        move.positions = new Uint32Array(selected[move.before]);
        byIndex[move.before] = move;
      }
      const [sx, , sz] = sec.size;
      eachSelected(sec, scope, (p, _slot, x, y, z) => {
        const move = byIndex[p];
        if (move) move.positions[--selected[p]] = (y * sz + z) * sx + x;
      });
    }
    return stage(next, moves, matches);
  }

  function stage(next, moves, matches, shift) {
    const edited = next.spatial ? remap(sec, moves, true) : raw.sec;
    if (next.shifts) next.net = movedChanges(raw, next, edited);
    const after = next.net.stored ? next : initial;
    const sections = after === initial ? raw.sec : edited;
    const token = Object.freeze({
      count: matches,
      ...(shift?.offset && {
        destination: shift.destination,
        hidden(vis) {
          let hidden = 0;
          for (const i of shift.indices) if (!vis[slot(sections, i + shift.delta)]) hidden++;
          return hidden;
        },
      }),
      total: next.net.total,
      ...(next.shifts && {
        changes: next.net.changes,
        erase: !!shift?.erase,
        check: () => ({
          shifts: moveRequest(raw, next, edited),
          stored: next.net.total,
          cells: movedChanges(raw, next, edited, true).cells,
        }),
      }),
      view: () => view(after, sections),
    });
    pending = { token, sections, edit: { before: draft, after, moves } };
    return token;
  }

  const canSave = () => !comparing && !pending && draft.net.stored > 0;
  return {
    occupiedIndex: (material) =>
      material?.pal.find((i) => (comparing ? initial : (pending?.edit.after ?? draft)).count[i]),
    count(from, scope, vis) {
      scope = checkedScope(scope, raw.sec.size);
      let count = 0,
        hidden = 0;
      const state = comparing ? initial : draft;
      if (scope && from) {
        if (!vis && scope.kind === 'all') {
          state.palette.forEach((e, i) => {
            if (e?.n === from) count += state.count[i];
          });
        } else
          eachSelected(comparing ? raw.sec : sec, scope, (p, k) => {
            if (state.palette[p]?.n !== from) return;
            count++;
            if (vis && !vis[k]) hidden++;
          });
      }
      return { count, hidden };
    },
    plan,
    erase(scope) {
      pending = undefined;
      if (comparing) return null;
      if (overlap) throw Error('This file has overlapping regions.');
      const box = checkedScope(scope, sec.size);
      if (box?.kind !== 'box' || box.min.some((v, k) => v !== box.max[k])) return null;
      const [x, y, z] = box.min;
      const i = (y * sec.size[2] + z) * sec.size[0] + x;
      const before = blockAt(sec, i);
      if (!before || draft.palette[before].air) return null;
      const { n, p } = draft.palette[before];
      const step = { erase: ['erase', i, draft.origin[before], p ? `${n}[${p}]` : n] };
      const shifts = { step, previous: draft.shifts, count: (draft.shifts?.count ?? 0) + 1 };
      if (shifts.count > 1_048_576) throw Error(tooMany);
      const count = draft.count.slice();
      count[before]--;
      return stage({ ...draft, spatial: true, shifts, count }, [{ before, after: 0, positions: [i] }], 1, step);
    },
    move(scope, offset) {
      pending = undefined;
      if (comparing) return null;
      if (overlap) throw Error('This file has overlapping regions.');
      const shift = planMove(sec, scope, offset);
      const shifts = { step: shift, previous: draft.shifts, count: (draft.shifts?.count ?? 0) + shift.indices.length };
      if (shifts.count > 1_048_576) throw Error(tooMany);
      return stage({ ...draft, spatial: true, shifts }, [shift], shift.indices.length, shift);
    },
    get carried() {
      return draft.shifts?.count ?? 0;
    },
    get shifts() {
      return canSave() && draft.shifts ? moveRequest(raw, draft, sec) : undefined;
    },
    cancelPlan() {
      pending = undefined;
    },
    apply(token) {
      if (!pending || pending.token !== token) return false;
      history = history.slice(0, cursor);
      history.push(pending.edit);
      sec = pending.sections;
      draft = pending.edit.after;
      pending = undefined;
      cursor++;
      revision++;
      return true;
    },
    async preview(change, draw) {
      const previous = [draft, sec, history, cursor, revision, comparing];
      if (!change()) return false;
      const current = revision,
        original = comparing;
      try {
        await draw(this.view());
        return true;
      } catch (error) {
        if (current === revision && original === comparing) {
          pending = undefined;
          [draft, sec, history, cursor, revision, comparing] = previous;
        }
        throw error;
      }
    },
    undo: () => step(false),
    redo: () => step(true),
    compare() {
      pending = undefined;
      if (!draft.net.total) return false;
      comparing = !comparing;
      return true;
    },
    view(original = comparing || !draft.net.stored) {
      return original ? view(initial, raw.sec) : view(draft, sec);
    },
    get revision() {
      return revision;
    },
    get canSave() {
      return canSave();
    },
    get states() {
      return canSave() && !draft.spatial ? draft.net.states : empty;
    },
    get cells() {
      if (!canSave() || !draft.spatial) return undefined;
      return draft.shifts ? movedChanges(raw, draft, sec, true).cells : cellGroups(sec, draft);
    },
    get changes() {
      return draft.net.changes;
    },
    get total() {
      return draft.net.total;
    },
    get stored() {
      return draft.net.stored;
    },
    get canUndo() {
      return !comparing && cursor > 0;
    },
    get canRedo() {
      return !comparing && cursor < history.length;
    },
    get comparing() {
      return comparing;
    },
  };
}
