// Which shortcut a keydown means. Letters follow the typed character, so Dvorak, AZERTY and QWERTZ keep the
// letters printed on their keys.

/** The shortcut name for `e`: a lowercase character, or a named key such as 'Escape' or 'ArrowUp'. */
export function shortcutKey(e) {
  if (!e.key) return e.key; // Chrome's autofill sends a keydown with no key
  // A non-Latin layout types no Latin letter on a letter key (Russian а on F, Thai ิ or Arabic لا on B), so the
  // physical key's letter stands in. Common covers digits and punctuation, Inherited the generic combining marks.
  // By script extension, so marks and punctuation of one script count as it: Arabic 101's Shift layer types ٍ on S
  // and ، on K, and those keys mean S and K as they do on QWERTY.
  // Not with Alt held: AltGr (Ctrl+Alt on Windows) types its own character, which mustn't become Ctrl+K or Ctrl+B.
  if (!e.altKey && /^Key[A-Z]$/.test(e.code) && /^[^\p{scx=Latin}\p{scx=Common}\p{scx=Inherited}]+$/u.test(e.key))
    return e.code[3].toLowerCase();
  if (e.key.length !== 1) return e.key;
  return e.key.toLowerCase();
}
