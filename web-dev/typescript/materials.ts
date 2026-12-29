type Tick = { total: number; tick?: string };
type Block = Tick & { n: string };
type Item = Tick & { id: string };
type Category = 'block' | 'entity' | 'container';

// Older ticks stored only an ID. Give each to the first matching row in the full list, before filtering or sorting.
export function materialTickKeys({
  mats,
  emats,
  cmats,
  spongeTicks,
}: {
  mats: readonly Block[];
  emats: readonly Item[];
  cmats: readonly Item[];
  spongeTicks?: Readonly<Record<string, { qualified: boolean; sources: number[]; total?: number }>>;
}) {
  const seen = new Set<string>();
  const legacy = new Map<string, string>();
  function assign(row: Tick, category: Category, id: string) {
    row.tick = `${category}|${id}`;
    if (!row.total || seen.has(id) || id.includes('|') || /^pin:-?\d+,-?\d+,-?\d+$/.test(id)) return;
    seen.add(id);
    legacy.set(row.tick, id);
  }
  // Either the original bare block or a held item could have owned this ID.
  // Reserve it even when a replacement removes the block from the current view.
  if (spongeTicks) {
    for (const row of [...emats, ...cmats]) {
      if (row.total && spongeTicks[`block|${row.id}`]?.qualified === false) seen.add(row.id);
    }
  }
  for (const row of mats) {
    assign(row, 'block', row.n);
    const group = spongeTicks?.[`block|${row.n}`];
    if (group) group.total = row.total;
  }
  for (const row of emats) assign(row, 'entity', row.id);
  for (const row of cmats) assign(row, 'container', row.id);
  return legacy;
}

type Materials = {
  mats: readonly (Block & { item: string; left?: number; unverified?: boolean })[];
  emats: readonly Item[];
  cmats: readonly (Item & { item: string | null })[];
  unknown?: readonly string[];
};
type Counts = readonly (readonly [string, number])[];
type Options = { checked?: boolean; hideItems?: boolean; raw?: { raw: Counts; left: Counts } | null };
type Row = {
  category: Category | 'raw' | 'leftover';
  blockId: string | null;
  itemId: string | null;
  quantity: number;
  remaining: number | null;
};

const canonical = (id: string | null) =>
  typeof id === 'string' && /^[a-z0-9_.-]+:[a-z0-9_./-]+$/.test(id) ? id : null;

export function materialRemaining(mat: Materials['mats'][number], checked = false) {
  return checked && !mat.unverified ? (mat.left ?? null) : null;
}

export function materialsJson(data: Materials, { checked, hideItems, raw }: Options) {
  const rows: Row[] = [];
  function add(
    category: Row['category'],
    block: string | null,
    item: string | null,
    quantity: number,
    remaining: number | null = null,
  ) {
    const blockId = canonical(block);
    const itemId = canonical(item);
    rows.push({ category, blockId, itemId, quantity, remaining });
  }
  const noItem = new Set(data.unknown);
  for (const mat of data.mats) if (mat.item === 'minecraft:air') noItem.add(mat.n);
  if (raw) {
    for (const [id, quantity] of raw.raw) {
      if (noItem.has(id)) add('raw', id, null, quantity);
      else add('raw', null, id, quantity);
    }
    for (const [id, quantity] of raw.left) add('leftover', null, id, quantity);
  } else {
    for (const mat of data.mats) {
      if (!mat.total) continue;
      const item = noItem.has(mat.n) ? null : mat.item;
      add('block', mat.n, item, mat.total, materialRemaining(mat, checked));
    }
    if (!hideItems) {
      for (const mat of data.emats) add('entity', null, mat.id, mat.total);
      for (const mat of data.cmats) add('container', null, mat.item, mat.total);
    }
  }
  const key = (row: Row) => `${row.category}:${row.blockId ?? row.itemId}`;
  rows.sort((first, second) =>
    key(first) < key(second) ? -1 : key(first) > key(second) ? 1 : first.quantity - second.quantity,
  );
  return JSON.stringify({ version: 1, mode: raw ? 'raw' : 'blocks', rows }, null, 2);
}

type Scope = { session: string; id: string; updated: number };
type Change = { row: string; generation: string; expected: string };
type Claims = { generation: string; rows: Partial<Record<string, { name: string; token?: string }>>; full?: boolean };

// A write may overtake a poll. Only its server reply can change the displayed owner.
export function materialClaims(
  current: () => Scope | null,
  send: (request: Scope | (Scope & Change)) => Promise<Claims & { conflict?: boolean }>,
  redraw: () => void,
  failed: (conflict: boolean) => void,
) {
  let board: (Claims & { key: string }) | null | undefined;
  let pending: { key: string; change?: Change } | null | undefined;
  const key = () => JSON.stringify(current());
  const visible = () => (board?.key === key() ? board : null);
  async function refresh(change?: Change) {
    const scope = current();
    const id = JSON.stringify(scope);
    if (!scope) {
      const hadBoard = board;
      pending = board = null;
      if (hadBoard) redraw();
      return;
    }
    if (pending?.key === id && (!change || pending.change)) return;
    if (change && board?.key !== id) return;
    const request = { key: id, change };
    pending = request;
    if (change) redraw();
    try {
      const result = await send({ ...scope, ...change });
      if (pending !== request || id !== key()) return;
      const next = { key: id, generation: result.generation, rows: result.rows, full: result.full };
      const changed = change || JSON.stringify(board) !== JSON.stringify(next);
      board = next;
      pending = null;
      if (changed) redraw();
      if (result.conflict) failed(true);
    } catch {
      if (pending !== request || id !== key()) return;
      pending = null;
      const hadBoard = board;
      board = null;
      if (hadBoard) redraw();
      if (change) failed(false);
    } finally {
      if (pending === request) pending = null;
    }
  }
  return {
    visible,
    busy: () => pending?.change && pending.key === key(),
    poll: () => refresh(),
    change(row: string, generation: string, expected: string) {
      const shown = visible();
      if (!shown || shown.generation !== generation || (shown.rows[row] ? shown.rows[row].token : '') !== expected)
        return failed(true);
      return refresh({ row, generation, expected });
    },
  };
}
