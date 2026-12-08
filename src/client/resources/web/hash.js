// The address bar names the open view, so Back and Forward move between the views the player picked.

/** The hash that names a view, such as #/shared/<id>. A BuildPrint placement's id has slashes and spaces. */
export const hashOf = (desc) => `#/${desc.type}${desc.id ? `/${encodeURIComponent(desc.id)}` : ''}`;

/**
 * Puts `hash` in the address bar. A view the player picked gets its own history entry, so Back returns to the one they
 * left; anything else (the first view, a fallback) replaces the current entry. The same hash adds nothing.
 */
export function showHash(hash, picked, { location, history } = globalThis) {
  if (location.hash === hash) return;
  const url = location.pathname + location.search + hash; // the hash alone would go by the page's <base>, if it has one
  if (picked && location.hash) history.pushState(null, '', url);
  else history.replaceState(null, '', url);
}
