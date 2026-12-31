// Draws a panel again without taking the keyboard focus off the control that has it.

/** The control in `next`, a newer copy of the panel `el`, that stands for `el`'s control `c`. Matched on what it's for. */
function counterpart(c, el, next) {
  if (c.localName === 'summary') return next.querySelector('summary');
  const own = (n) => /^(href|name|data-(?!tip$|key$|group$).*)$/.test(n) || (n === 'value' && c.type === 'radio');
  const attrs = c.id ? ['id'] : c.getAttributeNames().filter(own);
  if (!attrs.length) return null;
  const sel = c.localName + attrs.map((n) => `[${n}="${CSS.escape(c.getAttribute(n))}"]`).join('');
  const found = next.querySelectorAll(sel); // a share can be listed twice, so remember which one
  return found[[...el.querySelectorAll(sel)].indexOf(c)] || found[0];
}

/**
 * Draws `el` again without `box`. A control that moved keeps the focus, and one that left a list gives it to a row or
 * tick near it. Others give it up: the next key would press or type into whatever took it.
 */
function replace(el, next, box, now) {
  const kind = box.matches('.mat-tick') ? '.mat-tick' : '[data-desc]';
  const rows = [...el.querySelectorAll(kind)];
  const after = rows.filter((r) => box.compareDocumentPosition(r) & Node.DOCUMENT_POSITION_FOLLOWING);
  const before = rows.filter((r) => !after.includes(r)).reverse();
  const keyboard = box.matches(':focus-visible');
  const group = keyboard && box.dataset.expand;
  const remaining = group && next.querySelector(`[data-group="${CSS.escape(group)}"]`);
  const tick = keyboard && box.dataset.claim && next.querySelector(`[data-tick="${CSS.escape(box.dataset.claim)}"]`);
  const near = keyboard ? [box.closest(kind), ...after, ...before] : [];
  const to = now || remaining || tick || near.map((r) => r && counterpart(r, el, next)).find(Boolean);
  el.replaceChildren(...next.childNodes);
  to?.focus({ preventScroll: true });
}

/**
 * Replaces what's in `el`, except the control that has the focus: taken off the page, even for a moment, it would lose
 * the focus, close its dropdown and cut off IME composition.
 */
export function redraw(el, html, editor) {
  const box = document.activeElement;
  const next = el.cloneNode();
  next.innerHTML = html;
  if (box === el || !el.contains(box)) return el.replaceChildren(...next.childNodes);
  const now = counterpart(box, el, next);
  const path = (n, top) => (n === top ? '' : `${n.localName} ${path(n.parentNode, top)}`);
  if (!now || path(box, el) !== path(now, next)) return replace(el, next, box, now);
  if (now.disabled && box.localName === 'button') {
    // A disabled button can't have the focus, so until the focus leaves, it only says it's disabled
    now.removeAttribute('disabled');
    now.setAttribute('aria-disabled', 'true');
    const disable = () => {
      if (box.getAttribute('aria-disabled') !== 'true') return;
      box.removeAttribute('aria-disabled');
      box.disabled = true;
    };
    box.addEventListener('blur', disable, { once: true });
  }
  const { value, checked } = now; // moving a dropdown's options changes what it has picked
  if (box.localName !== 'textarea' && box.innerHTML !== now.innerHTML) box.replaceChildren(...now.childNodes);
  for (let a = box, b = now; a !== el; a = a.parentNode, b = b.parentNode) {
    for (const n of a.getAttributeNames()) if (!b.hasAttribute(n)) a.removeAttribute(n);
    for (const { name, value } of b.attributes) if (a.getAttribute(name) !== value) a.setAttribute(name, value);
    // The editor can sit immediately before the row containing its Save button.
    const field = editor && a.previousElementSibling === editor ? b.previousElementSibling : null;
    const keep =
      field &&
      field.id === editor.id &&
      field.dataset.for === editor.dataset.for &&
      field.placeholder === editor.placeholder &&
      field.value === editor.value;
    const first = keep ? editor : a;
    const from = keep ? field : b;
    while (first.previousSibling) first.previousSibling.remove();
    while (a.nextSibling) a.nextSibling.remove();
    while (from.previousSibling) a.parentNode.prepend(from.previousSibling);
    while (b.nextSibling) a.parentNode.append(b.nextSibling);
  }
  if (box.value !== value) box.value = value;
  if (box.checked !== checked) box.checked = checked;
}
