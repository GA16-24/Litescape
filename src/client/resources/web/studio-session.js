import { counts } from './sections.js';
import { applySwaps, keepsData } from './swap.js';

const empty = Object.freeze([]);

/** The save request and the inspector describe the same original-to-draft states, even after a merge. */
function summary(original, palette, count, storedCounts) {
  const states = [];
  const changes = new Map();
  let total = 0;
  let stored = 0;
  palette.forEach((to, i) => {
    const from = original[i];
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
  return {
    total,
    stored,
    states: Object.freeze(states),
    changes: Object.freeze([...changes.values()].map(Object.freeze)),
  };
}

/** One session per file read. A save belongs to both this session and its edit revision. */
export function studioSession(raw) {
  const count = counts(raw.sec, raw.palette.length);
  const storedCounts = raw.storedCounts ?? count;
  let palette = raw.palette.slice();
  let tex = raw.tex;
  let history = [];
  let cursor = 0;
  let revision = 0;
  let comparing = false;
  let net = { total: 0, stored: 0, states: empty, changes: empty };

  function step(forward) {
    const edit = history[forward ? cursor : cursor - 1];
    if (comparing || !edit) return false;
    for (const { i, before, after } of edit.entries) palette[i] = forward ? after : before;
    tex = forward ? tex.concat(edit.added) : tex.slice(0, tex.length - edit.added.length);
    cursor += forward ? 1 : -1;
    revision++;
    net = summary(raw.palette, palette, count, storedCounts);
    return true;
  }

  return {
    occupiedIndex: (material) => material?.pal.find((i) => count[i]),
    // Keep redo entries and texture references intact until the viewer accepts the new mesh.
    async preview(change, draw) {
      const previous = [palette.slice(), tex, history.slice(), cursor, revision, comparing, net];
      try {
        if (!change()) return false;
        await draw(this.view());
        return true;
      } catch (error) {
        [palette, tex, history, cursor, revision, comparing, net] = previous;
        throw error;
      }
    },
    replace(from, to, blocks) {
      if (comparing || from === to || !blocks.get(to)) return false;
      const next = { palette, tex, terrainFrom: raw.terrainFrom };
      const [indices] = applySwaps(next, [{ from, to }], blocks);
      const entries = [];
      for (const i of indices) {
        if (!storedCounts[i]) continue;
        const before = palette[i],
          after = next.palette[i];
        if (after.air || after.n !== to || (before.be && !keepsData(from, before.be, to, after.be))) return false;
        entries.push({ i, before, after });
      }
      if (!entries.length) return false;
      history.length = cursor;
      history.push({ entries, added: next.tex.slice(tex.length) });
      return step(true);
    },
    undo: () => step(false),
    redo: () => step(true),
    compare() {
      if (!net.total) return false;
      comparing = !comparing;
      return true;
    },
    view(original = comparing || !net.stored) {
      // prepare() assigns material indices to entries and show() appends textures to the list.
      return {
        ...raw,
        palette: (original ? raw.palette : palette).map((e) => e && { ...e }),
        tex: (original ? raw.tex : tex).slice(),
        swapped: original ? 0 : net.total,
      };
    },
    get revision() {
      return revision;
    },
    get states() {
      return comparing ? empty : net.states;
    },
    get changes() {
      return net.changes;
    },
    get total() {
      return net.total;
    },
    get stored() {
      return net.stored;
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
