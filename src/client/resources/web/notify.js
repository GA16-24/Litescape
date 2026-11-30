// System notifications for what happens while the player is in Minecraft: which events are new, and their text. No DOM,
// so web-dev/notify.test.mjs can check it.

/** How often a hidden page checks the open build's progress, when finished-build notifications are on. */
export const SLOW = 30_000;
/** How long an event no longer in the list stays remembered as told. */
const KEEP = 30 * 86400e3;

/**
 * The events a live server's share list holds. `tell` marks the ones worth a notification when they're new; the rest
 * are only remembered, so accepting a request doesn't later read as an update to it.
 */
export function shareEvents(server, shares, isPending) {
  return shares
    .filter((s) => !s.mine)
    .flatMap((s) => [
      { kind: 'request', key: `request:${server}:${s.id}`, share: s, tell: isPending(s) },
      { kind: 'update', key: `update:${server}:${s.id}:${s.updated}`, share: s, tell: s.answer === 'accepted' },
    ]);
}

/** A build's progress went to 100%. Its first known progress (just opened, or the page just loaded) is only remembered. */
export const doneEvent = (server, key, name, before, pct) =>
  pct === 1
    ? [{ kind: 'done', key: `done:${server}:${key}`, name, view: key, tell: before !== undefined && before < 1 }]
    : [];

/**
 * Records `events` in `told` (key -> when first seen, shared by every viewer page and kept across reloads) and returns
 * the new ones to tell. A `quiet` pass, the page's first look at a server, only records. Old keys no longer listed go.
 */
export function claim(told, events, now, quiet) {
  const listed = new Set(events.map((e) => e.key));
  for (const k of Object.keys(told)) if (!listed.has(k) && now - told[k] > KEEP) delete told[k];
  const fresh = events.filter((e) => !Object.hasOwn(told, e.key));
  for (const e of fresh) told[e.key] = now;
  return quiet ? [] : fresh.filter((e) => e.tell);
}

/** Player-chosen text for a notification: one line, at most `n` characters. */
export function clip(s, n = 48) {
  const c = [
    ...String(s ?? '')
      .replace(/\s+/g, ' ')
      .trim(),
  ];
  return c.length > n ? `${c.slice(0, n - 1).join('')}…` : c.join('');
}

/** One notification per kind: a single event by name, several as one summary. `open` is the view a click opens. */
export function messages(events, t) {
  const out = [];
  for (const kind of ['request', 'update', 'done']) {
    const list = events.filter((e) => e.kind === kind);
    if (!list.length) continue;
    const first = list[0];
    const open = kind === 'done' ? first.view : `shared:${first.share.id}`;
    const names = clip(list.map((e) => clip(e.share?.name ?? e.name, 32)).join(', '), 120);
    let title;
    if (kind === 'done') title = t('Build finished');
    else if (list.length > 1) title = t(kind === 'request' ? 'New share requests' : 'Shared schematics updated');
    else
      title = t(
        kind === 'request' ? '{name} wants to share a schematic with you' : '{name} updated a shared schematic',
        {
          name: clip(first.share.ownerName, 24),
        },
      );
    out.push({ title, body: names, tag: first.key, open });
  }
  return out;
}

/** What the build-progress poll does now: the full status, only the counts (hidden page, slowly), or nothing yet. */
export function statusPoll({ hidden, watch, now, last }) {
  if (!hidden) return 'full';
  return watch && now - last >= SLOW ? 'counts' : 'wait';
}
