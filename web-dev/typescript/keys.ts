// Which shortcut a keydown means. Letters follow the typed character, so Dvorak, AZERTY and QWERTZ keep the
// letters printed on their keys.

type ShortcutEvent =
  | { readonly key: string; readonly code: string; readonly altKey?: boolean }
  | { readonly key?: undefined };

/** The shortcut name for `e`: a lowercase character, or a named key such as 'Escape' or 'ArrowUp'. */
export function shortcutKey(e: ShortcutEvent): string | undefined {
  if (!e.key) return e.key; // Chrome's autofill sends a keydown with no key
  // A non-Latin layout types no Latin letter on a letter key (Russian а on F), so the physical key's letter stands in.
  // Common (digits, punctuation) and Inherited (combining marks) don't count; by script extension, a script's own marks
  // and punctuation do: Arabic 101's Shift layer types ٍ on S and ، on K, which mean S and K as on QWERTY.
  // Not with Alt held: AltGr (Ctrl+Alt on Windows) types its own character, which mustn't become Ctrl+K or Ctrl+B.
  if (!e.altKey && /^Key[A-Z]$/.test(e.code) && /^[^\p{scx=Latin}\p{scx=Common}\p{scx=Inherited}]+$/u.test(e.key))
    return e.code[3].toLowerCase();
  if (e.key.length !== 1) return e.key;
  return e.key.toLowerCase();
}
