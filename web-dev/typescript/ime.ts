type ImeKey = {
  readonly isComposing: boolean;
  readonly keyCode: number;
  stopImmediatePropagation(): void;
};

type KeyTarget = {
  addEventListener(type: 'keydown', listener: (event: ImeKey) => void, capture: true): void;
};

// While an IME composes a word, Enter, the arrows and Escape pick, confirm or cancel it, so those keydowns
// must not reach the viewer's own handlers. Registered in the capture phase on window, it runs before all of them.
// Safari sends the confirming Enter with isComposing false and keyCode 229.
export function holdImeKeys(win: KeyTarget): void {
  win.addEventListener(
    'keydown',
    (e) => {
      if (e.isComposing || e.keyCode === 229) e.stopImmediatePropagation();
    },
    true,
  );
}
