import { shortcutKey } from './keys.js';
import { blockSpan } from './picking.js';

const steps = {
  ArrowLeft: [0, -1],
  ArrowRight: [0, 1],
  ArrowUp: [2, -1],
  ArrowDown: [2, 1],
  PageUp: [1, 1],
  PageDown: [1, -1],
};

// A span can cross air. Snapping to a nearby solid block changes the other axes on pitched roofs.
export function stepTarget(at, key, origin, size) {
  const [axis, delta] = steps[key];
  const next = at.slice();
  next[axis] = Math.max(origin[axis], Math.min(origin[axis] + size[axis] - 1, at[axis] + delta));
  return next;
}

// The catalog and source check can finish long after a file or corner changes.
// Bind both operations to the original session and scope before the first await.
export function replacementRequest(host, session, source, scope, live) {
  return {
    live,
    async plan(from, to) {
      const info = await host.blockInfo(to);
      return live() ? session.plan(from, to, new Map([[to, info]]), scope) : null;
    },
    async apply(plan) {
      if (!live()) return false;
      await host.checkSource(source);
      return live() && session.apply(plan);
    },
  };
}

const paths = {
  corner: 'M4 10V4h6m4 16h6v-6M6 18 18 6m-5 0h5v5',
  whole: 'M12 2 3 7v10l9 5 9-5V7zM3 7l9 5 9-5m-9 5v10',
  apply: 'M4 12l5 5L20 6',
  cancel: 'M6 6l12 12M6 18 18 6',
  select: 'M4 3l16 9-7 1-4 7z',
  measure: 'M3 15L15 3l6 6L9 21z M7 11l3 3 M11 7l3 3 M15 3l3 3',
  move: 'M12 2v20M2 12h20M8 6l4-4 4 4M8 18l4 4 4-4M6 8l-4 4 4 4m12-8 4 4-4 4',
  erase: 'M3 14 14 3l7 7-10 10H9l-6-6Zm5-5 7 7m-5 4h11',
  replace: 'M4 8h16l-4-4M20 16H4l4 4',
  compare: 'M12 2v20M8 5H3v14h5M16 5h5v14h-5',
  fit: 'M9 4H4v5m11-5h5v5M4 15v5h5m11-5v5h-5',
  grid: 'M3 3h18v18H3zM9 3v18M15 3v18M3 9h18M3 15h18',
  out: 'M5 12h14',
  in: 'M5 12h14M12 5v14',
  clear: 'M6 6l12 12M6 18 18 6',
};

const shortcuts = {
  v: 'select',
  m: 'measure',
  r: 'replace',
  t: 'move',
  c: 'compare',
  f: 'fit',
  g: 'grid',
  i: 'inspector',
  '+': 'in',
  '-': 'out',
  '?': 'shortcuts',
  '/': 'search',
};
const modified = { k: 'search', z: 'undo', s: 'review', b: 'sidebar' };

export function studioKey(e, state, onCanvas) {
  if (e.defaultPrevented || e.altKey || e.isComposing || e.keyCode === 229 || state.replacing || state.busy) return;
  if (e.target?.isContentEditable || e.target?.closest?.('input,textarea,select,dialog,[role="dialog"]')) return;
  const k = shortcutKey(e);
  if (e.metaKey || e.ctrlKey) return e.shiftKey ? (k === 'z' ? 'redo' : null) : modified[k];
  if (e.shiftKey && k === 'Enter' && onCanvas && state.anchor && !state.original && !state.measuring && !state.pending)
    return 'extend';
  if (e.shiftKey && k !== '+' && k !== '?') return;
  if (k === 'Escape') {
    if (state.pending) return 'cancel';
    if (state.extending) return 'corner';
    if (state.original && !state.measuring) return 'compare';
    if (state.measuring) return 'clear';
    if (state.anchor || state.whole) return 'deselect';
    if (state.points.length) return 'clear';
    return;
  }
  if (onCanvas && Object.hasOwn(steps, k)) return k;
  if (onCanvas && k === 'Enter') return state.pending ? 'apply' : 'pick';
  return shortcuts[k === '=' ? '+' : k];
}

const coords = ([x, y, z]) => `X ${x}   Y ${y}   Z ${z}`;
const span = (a, b) => blockSpan(a, b).size.join(' × ');

export function studioTools({ root, canvas, state, action, preview, occupied, start, t }) {
  const mod = /Mac|iPhone|iPad/.test(navigator.platform) ? '⌘' : 'Ctrl';
  const labels = {
    select: t('Select'),
    corner: t('Opposite corner'),
    whole: t('Whole build'),
    apply: t('Apply'),
    cancel: t('Cancel'),
    deselect: t('Clear selection'),
    measure: t('Measure'),
    move: t('Move'),
    erase: t('Erase'),
    replace: t('Replace'),
    compare: t('Compare'),
    grid: t('Ground grid'),
    fit: t('Fit to view'),
    out: t('Zoom out'),
    in: t('Zoom in'),
    undo: t('Undo'),
    redo: t('Redo'),
    review: t('Review copy'),
    inspector: t('Toggle inspector'),
    sidebar: t('Toggle sidebar'),
    shortcuts: t('Keyboard shortcuts'),
    clear: t('Clear measurement'),
    exit: t('Exit Studio'),
    search: t('Search commands'),
  };
  const keys = Object.fromEntries(Object.entries(shortcuts).map(([k, id]) => [id, k.toUpperCase()]));
  for (const [k, id] of Object.entries(modified)) keys[id] = `${mod} ${k.toUpperCase()}`;
  keys.redo = `${mod} Shift Z`;
  keys.clear = keys.cancel = keys.deselect = 'Esc';
  keys.apply = 'Enter';
  keys.corner = 'Shift + Enter';
  const buttons = {};
  function button(id, text = false) {
    const b = document.createElement('button');
    b.type = 'button';
    b.dataset.tool = id;
    b.innerHTML = `<svg class="i" viewBox="0 0 24 24" aria-hidden="true"><path d="${paths[id]}"/></svg>`;
    if (text) b.append(document.createElement('span'));
    b.onclick = () => run(id);
    buttons[id] = b;
    return b;
  }

  root.setAttribute('role', 'group');
  root.setAttribute('aria-label', t('Studio tools'));
  root.innerHTML =
    '<div class="st-readout" role="status"><strong></strong><span></span><small></small></div><div class="st-actions"></div>';
  const [line, bar] = root.children;
  const [title, hint, target] = line.children;
  const ratio = document.createElement('small');
  bar.append(
    button('select', true),
    button('corner', true),
    button('whole', true),
    button('measure', true),
    button('move', true),
    button('erase', true),
    button('replace', true),
    button('compare', true),
    button('clear'),
    button('cancel', true),
    button('apply', true),
    button('grid'),
    button('fit'),
    button('out'),
    ratio,
    button('in'),
  );
  let aim = null;
  const focus = () => canvas.focus({ preventScroll: true });

  function enabled(id, s) {
    if (s.busy || s.replacing) return false;
    if (s.pending) return id === 'apply' ? s.canApply : ['cancel', 'grid', 'fit', 'in', 'out'].includes(id);
    switch (id) {
      case 'apply':
      case 'cancel':
        return false;
      case 'whole':
        return !s.original && !s.whole;
      case 'corner':
        return !!s.anchor && !s.measuring && !s.original;
      case 'deselect':
        return !!(s.anchor || s.whole) && !s.measuring && !s.original;
      case 'move':
        return s.canMove;
      case 'erase':
        return s.canErase;
      case 'replace':
        return !s.original && s.canReplace;
      case 'compare':
        return s.canCompare || s.original;
      case 'undo':
        return !s.original && s.canUndo;
      case 'redo':
        return !s.original && s.canRedo;
      case 'review':
        return !s.original && s.canSave;
      case 'clear':
        return s.measuring || s.points.length > 0;
      default:
        return true;
    }
  }

  function run(id) {
    const s = state();
    if (!enabled(id, s)) return;
    if (id === 'in' || id === 'out') return action('zoom', id === 'in' ? 1 : -1);
    if (['measure', 'select', 'clear', 'deselect', 'corner', 'whole', 'cancel', 'apply'].includes(id)) focus();
    if (id === 'clear') aim = null;
    action(id);
  }

  function commands() {
    const s = state();
    const titles = {
      select: t('Select a block'),
      measure: s.measuring ? t('Stop measuring') : t('Measure between blocks'),
      replace: t('Replace material'),
      compare: s.original ? t('Show edits') : t('Compare with original'),
    };
    return Object.keys(labels)
      .filter((id) => id !== 'search' && enabled(id, s))
      .map((id) => ({
        title: titles[id] || labels[id],
        key: keys[id],
        sub: id === 'replace' ? s.selected : '',
        run: () => run(id),
      }));
  }

  function readout(s) {
    const [from, to] = s.points;
    const solid = aim && occupied(aim);
    const aiming = s.measuring || s.extending;
    line.classList.toggle('aiming', aiming && !s.replacing);
    if (s.replacing) {
      title.textContent = t('Replace {block} with…', { block: s.selected });
      hint.textContent = s.summary;
    } else if (s.pending) {
      title.textContent = s.pending;
      hint.textContent = s.summary;
    } else if (aiming) {
      title.textContent = s.extending
        ? t('Opposite corner')
        : from
          ? t('Pick the second block')
          : t('Pick the first block');
      const confirm = solid ? `   Enter · ${t('Set endpoint')}` : '';
      hint.textContent = `X ← →   Z ↑ ↓   Y Page Up / Page Down${confirm}`;
    } else if (s.original) {
      title.textContent = t('Original view');
      hint.textContent = `C · ${t('Show edits')}`;
    } else if (s.summary) {
      title.textContent = s.selected;
      hint.textContent = s.summary;
    } else if (to) {
      title.textContent = span(from, to);
      hint.textContent = t('Both ends included');
    } else {
      title.textContent = s.selected || t('Select material');
      hint.textContent = t('Select a block');
    }
    target.textContent =
      aim && !s.replacing && !s.pending
        ? [
            s.extending && span(s.anchor, aim),
            s.measuring && from && span(from, aim),
            coords(aim),
            !solid && t('Empty space'),
          ]
            .filter(Boolean)
            .join(' · ')
        : '';
  }

  function render() {
    const s = state();
    const pressed = {
      select: !s.measuring && !s.replacing && !s.original,
      corner: s.extending,
      measure: s.measuring,
      replace: s.replacing,
      compare: s.original,
      grid: s.grid,
    };
    for (const [id, b] of Object.entries(buttons)) {
      const label = id === 'compare' && s.original ? t('Show edits') : labels[id];
      b.setAttribute('aria-label', label);
      b.title = keys[id] ? `${label}   ${keys[id]}` : label;
      if (b.children[1]) b.children[1].textContent = label;
      if (id in pressed) b.setAttribute('aria-pressed', String(pressed[id]));
      b.disabled = !enabled(id, s);
    }
    for (const id of ['select', 'measure', 'replace', 'compare']) buttons[id].hidden = !!s.pending;
    buttons.apply.hidden = buttons.cancel.hidden = !s.pending;
    buttons.corner.hidden = !!(s.pending || !s.anchor || s.measuring || s.original);
    buttons.move.hidden = buttons.corner.hidden || s.extending;
    buttons.erase.hidden = !s.canErase;
    buttons.whole.hidden = !!(s.pending || s.anchor || s.whole || s.measuring || s.original);
    buttons.clear.hidden = !!s.pending || (!s.measuring && !s.points.length);
    ratio.textContent = `${Math.round(s.zoom * 100)}%`;
    if (!aim && (s.measuring || s.extending)) aim = s.extending ? s.anchor : s.points[0] || start();
    preview(aim);
    readout(s);
  }

  function hover(at) {
    if (aim === at || (at && aim && at.every((v, i) => v === aim[i]))) return;
    aim = at;
    preview(at);
    readout(state());
  }

  function pick(at, shift = false) {
    const s = state();
    if (!at || !occupied(at) || s.busy || s.replacing || (s.original && !s.measuring)) return;
    focus();
    hover(at);
    if (shift && !s.measuring && !s.anchor) return;
    action(s.measuring ? 'endpoint' : shift || s.extending ? 'extend' : 'select', at);
  }

  function keydown(e) {
    const s = state();
    const id = studioKey(e, s, e.target === canvas);
    if (!id) return false;
    e.preventDefault();
    if (Object.hasOwn(steps, id)) {
      const at = aim || (!s.measuring && s.anchor) || s.points[0] || start();
      if (at) hover(stepTarget(at, id, s.origin, s.size));
    } else if (!e.repeat || id === 'out' || id === 'in') {
      if (id !== 'pick' && id !== 'extend') run(id);
      else if (aim) pick(aim, id === 'extend');
      else hover((!s.measuring && s.anchor) || s.points[0] || start());
    }
    return true;
  }

  render();
  return {
    hover,
    pick,
    keydown,
    commands,
    render,
    destroy() {
      preview(null);
      root.replaceChildren();
    },
  };
}
