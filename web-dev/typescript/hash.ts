// The address bar names the open view, so Back and Forward move between the views the player picked.

type View = { type: 'selection' | 'placement' | 'shared' | 'file'; id?: string };
type Navigation = {
  location: Pick<Location, 'hash' | 'pathname' | 'search'>;
  history: Pick<History, 'pushState' | 'replaceState'>;
};

/** The hash that names a view, such as #/shared/<id>. A BuildPrint placement's id has slashes and spaces. */
export const hashOf = (desc: View): string => `#/${desc.type}${desc.id ? `/${encodeURIComponent(desc.id)}` : ''}`;

/**
 * Puts `hash` in the address bar. A view the player picked gets its own history entry, so Back returns to the one they
 * left; anything else (the first view, a fallback) replaces the current entry. The same hash adds nothing.
 */
export function showHash(hash: string, picked: boolean, { location, history }: Navigation = globalThis): void {
  if (location.hash === hash) return;
  const url = location.pathname + location.search + hash; // the hash alone would go by the page's <base>, if it has one
  if (picked && location.hash) history.pushState(null, '', url);
  else history.replaceState(null, '', url);
}
