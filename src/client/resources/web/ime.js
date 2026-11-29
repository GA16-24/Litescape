// While an IME composes a word, Enter, the arrows and Escape pick, confirm or cancel it, so those keydowns
// must not reach the viewer's own handlers. Registered in the capture phase on window, it runs before all of them.
// Safari sends the confirming Enter with isComposing false and keyCode 229.
export function holdImeKeys(win) {
  win.addEventListener(
    'keydown',
    (e) => {
      if (e.isComposing || e.keyCode === 229) e.stopImmediatePropagation();
    },
    true,
  );
}
