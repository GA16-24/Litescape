// System notifications for what happens while the player is in Minecraft: which events are new, and their text. No DOM,
// so web-dev/notify.test.mjs can check it.

/** How often a hidden page checks the open build's progress, when finished-build notifications are on. */
export const SLOW = 30_000;
const DAY = 86400e3;
/** How long an event stays remembered as told after it was last seen. */
const KEEP = 30 * DAY;

/**
 * The events a live server's share list holds. `tell` marks the ones worth a notification when they're new. A pending
 * request's update is only remembered, so accepting it doesn't later read as an update.
 */
export function shareEvents(server, shares, isPending) {
  return shares
    .filter((s) => !s.mine)
    .flatMap((s) => [
      // only while pending: an operator sees a share while it's private, and it becomes a request when it opens up
      ...(isPending(s) ? [{ kind: 'request', key: `request:${server}:${s.id}`, server, share: s, tell: true }] : []),
      { kind: 'update', key: `update:${server}:${s.id}:${s.updated}`, server, share: s, tell: s.answer === 'accepted' },
    ]);
}

/** A build's progress went to 100%. Its first known progress (just opened, or the page just loaded) is only remembered. */
export const doneEvent = (server, key, name, before, pct) =>
  pct === 1
    ? [
        {
          kind: 'done',
          key: `done:${server}:${key}`,
          server,
          name,
          view: key,
          tell: before !== undefined && before < 1,
        },
      ]
    : [];

/** A preview can reach 100% without the actual build finishing. Keep its counts out of the sidebar and notifications. */
export function recordProgress(progress, server, key, name, pct, preview) {
  if (preview) return [];
  const before = progress.get(key);
  progress.set(key, pct);
  return doneEvent(server, key, name, before, pct);
}

/** Records `events` in `told` (key -> when last seen, at most a day out, shared by every viewer page and kept across
 * reloads) and returns the new ones to tell. A `quiet` pass, the page's first look at a server, only records. Keys
 * unseen for KEEP go, so a server left that long is told about again unless the page reloaded in between. */
export function claim(told, events, now, quiet) {
  const fresh = events.filter((e) => !Object.hasOwn(told, e.key));
  for (const e of events) if (!Object.hasOwn(told, e.key) || now - told[e.key] > DAY) told[e.key] = now;
  for (const k of Object.keys(told)) if (now - told[k] > KEEP) delete told[k];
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

/** One notification per kind: a single event by name, several as one summary. A click opens `open` on `server`. */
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
    out.push({ title, body: names, tag: first.key, open, server: first.server });
  }
  return out;
}

/** What the build-progress poll does now: the full status, only the counts (hidden page, slowly), or nothing yet. */
export function statusPoll({ hidden, watch, now, last }) {
  if (!hidden) return 'full';
  return watch && now - last >= SLOW ? 'counts' : 'wait';
}
