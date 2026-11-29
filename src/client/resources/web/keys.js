// Which shortcut a keydown means. Letters follow the typed character, so Dvorak, AZERTY and QWERTZ keep the
// letters printed on their keys.

/** The shortcut name for `e`: a lowercase character, or a named key such as 'Escape' or 'ArrowUp'. */
export function shortcutKey(e) {
  if (e.key?.length !== 1) return e.key; // Chrome's autofill sends a keydown with no key
  // A non-Latin layout types no Latin letter on a letter key (Russian а on F), so the physical key's letter stands in.
  if (/^(?!\p{Script=Latin})\p{L}$/u.test(e.key) && /^Key[A-Z]$/.test(e.code)) return e.code[3].toLowerCase();
  return e.key.toLowerCase();
}
