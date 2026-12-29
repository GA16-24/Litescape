// The shell owns the draft. The viewer keeps its camera, canvas, live section data and native picker.
import { fmt, lang, t as shared } from './i18n.js';
import { blockSpan } from './picking.js';
import { blockXYZ, eachBlock, slotXYZ } from './sections.js';
import { readStudioCopy, saveStudio } from './studio-copy.js';
import { selectBothHalves } from './studio-door.js';
import labels from './studio-locales.js';
import { canErase, selectionBox } from './studio-selection.js';
import { studioSession } from './studio-session.js';
import { replacementRequest, studioTools } from './studio-tools.js';

import { translator } from './translate.js';

const localLabels = labels[lang] ?? {};
const { t: labelFor } = translator(lang, localLabels, {});
const t = (key, vars) => (Object.hasOwn(localLabels, key) ? labelFor(key, vars) : shared(key, vars));

export function workspace(host) {
  const { S, canvas, icon, esc, matIcon, nameOf, api } = host;
  const app = document.getElementById('app');
  const shell = document.createElement('div');
  shell.id = 'studio';
  const dock = document.createElement('div');
  dock.id = 'studio-tools';
  const local = (id) => shell.querySelector(`#st-${id}`);
  const button = (id, label, html, disabled = false) =>
    `<button type="button" data-action="${id}" aria-label="${esc(label)}" title="${esc(label)}" ${disabled ? 'disabled' : ''}>${html ?? esc(label)}</button>`;
  const image = (m) => `<img width="20" height="20" alt="" src="${matIcon(m)}">`;
  const modes = { all: t('All'), below: t('Up to'), single: t('Layer') };
  const width = matchMedia('(max-width: 960px)');
  const baseTab = canvas.getAttribute('tabindex');
  let session = studioSession(S.raw.data),
    source = S.raw.data,
    receipt = null,
    attempt = null,
    busy = false,
    dead = false,
    stale = false;
  let measuring = S.pickMode === 'measure' && S.measure.length < 2;
  let selected,
    tools,
    materials,
    first,
    scope,
    anchor,
    chosen,
    lookup,
    selectionWarning = null,
    extending = false,
    matches,
    pending,
    generation = 0,
    zoomBase = host.scale(),
    grid = true;
  const material = () => pending?.material || S.data.mats[S.data.palette[selected]?.mid];
  const xyz = (at) => at.map((v, i) => v - source.origin[i]);
  const occupied = (at) => {
    const p = xyz(at);
    return p.every((v, i) => v >= 0 && v < source.size[i]) && !!S.vis?.[slotXYZ(S.data.sec, ...p)];
  };
  // Recount on selection, draft or visibility changes only, never on hover or camera movement.
  function recount() {
    const m = material();
    matches =
      scope && m && S.vis && !session.comparing ? { ...session.count(m.n, scope, S.vis), total: m.cells } : null;
  }
  function invalidate() {
    generation++;
    lookup = null;
    selectionWarning = null;
    session.cancelPlan();
  }
  function warnSelection(message, reveal = true) {
    selectionWarning = message;
    if (!reveal) return;
    showPanel();
    local('panel').scrollTop = 0;
  }
  function selectScope(next, at) {
    invalidate();
    if (!at || at !== anchor) chosen = null;
    scope = next;
    anchor = at;
    extending = false;
    host.bounds(scope?.kind === 'box' ? scope : null);
    recount();
  }
  function scopeSummary() {
    if (pending?.plan.erase) return anchor.join(', ');
    if (pending?.offset) {
      const { min, max } = pending.plan.destination;
      const coords = (p) => p.map((v, i) => v + source.origin[i]).join(', ');
      return [
        amount(pending.plan.count),
        pending.hidden && t('{n} hidden', { n: pending.hidden }),
        t('{n} positions changed', { n: pending.plan.total }),
        `${t('To')} ${coords(min)}${pending.plan.count > 1 ? ` → ${coords(max)}` : ''}`,
      ]
        .filter(Boolean)
        .join(' · ');
    }
    if (!matches) return '';
    const size = scope.kind === 'all' ? t('Whole build') : scope.max.map((v, i) => v - scope.min[i] + 1).join(' × ');
    const n = pending?.plan.count ?? matches.count;
    const count = t('Matches · {n} of {total}', { n, total: matches.total });
    return [size, count, matches.hidden && t('{n} hidden', { n: matches.hidden })].filter(Boolean).join(' · ');
  }
  let indexed, rendered;
  function indexView() {
    const d = S.data;
    if (indexed !== d.mats) {
      indexed = d.mats;
      materials = d.mats.filter((m) => m.cells).sort((a, b) => b.cells - a.cells);
      if (anchor && !pending) {
        // Redo and Compare may split or merge palette entries. Follow the cell unless
        // the creator explicitly picked another material from the list.
        const override = chosen && materials.find((m) => m.n === chosen);
        selected = override ? session.occupiedIndex(override) : blockXYZ(d.sec, ...xyz(anchor));
      } else if (!material()?.cells)
        selected = session.occupiedIndex(materials.find((m) => m === d.mats[S.iso]) || materials[0]);
    }
    first = new Map();
    // A layer change can finish after the catalog lookup. Count the committed draft's
    // slots against the completed preview mesh before enabling Apply.
    recount();
    if (!S.vis) return;
    if (pending?.offset) pending.hidden = pending.plan.hidden(S.vis);
    eachBlock(d.sec, (_, p, k, x, y, z) => {
      if (!S.vis?.[k]) return;
      const n = d.palette[p]?.n;
      const prev = first.get(n);
      if (!prev || z > prev[2] || (z === prev[2] && (x < prev[0] || (x === prev[0] && y > prev[1]))))
        first.set(n, [x, y, z]);
    });
  }
  const canMove = () =>
    !!anchor && !session.comparing && !measuring && !extending && !stale && !pending && !lookup && !!S.vis;
  const state = () => ({
    origin: source.origin,
    size: source.size,
    points: S.measure,
    measuring,
    grid,
    busy,
    selected: material()?.name,
    anchor,
    extending,
    whole: scope?.kind === 'all',
    summary: scopeSummary(),
    canMove: canMove(),
    canErase: canMove() && canErase(scope, matches, host.layerRange()),
    pending: pending?.offset
      ? `${t('Move')} · ${pending.offset.map((v, i) => `${'XYZ'[i]} ${v > 0 ? '+' : ''}${v}`).join('  ')}`
      : pending?.plan.erase
        ? `${t('Erase')} · ${pending.material.name}`
        : pending && `${pending.material.name} → ${nameOf(pending.to)}`,
    canApply: !!pending?.request.live() && !!S.vis,
    zoom: host.scale() / zoomBase,
    replacing: host.replacing(),
    original: session.comparing,
    canCompare: !pending && !!session.total,
    canReplace: !lookup && !pending && !measuring && !extending && !!matches?.count && !stale && !!S.vis,
    canSave: !busy && !pending && session.canSave && !stale && !!S.vis,
    canUndo: !pending && session.canUndo,
    canRedo: !pending && session.canRedo,
  });
  const file = () => `${esc(host.file())}.litematic`;
  const amount = (n) => t('{n} blocks', { n });
  const summary = () =>
    pending?.plan.changes || session.carried
      ? t('{n} positions changed', { n: pending?.plan.changes ? pending.plan.total : session.total })
      : t('{n} of {total} block positions changed', { n: session.total, total: S.data.nonAir });
  const covered = (count, stored) =>
    stored > count
      ? `<small>${t('{n} edits in the file, including {covered} covered by other regions', { n: stored, covered: stored - count })}</small>`
      : '';
  const delta = () =>
    (pending?.plan.changes ?? session.changes)
      .map(
        ({ from, to, before, after, count, stored }) =>
          `<div class="st-diff"><span>${esc(nameOf(from))} ${esc(before || '')}<br>→ ${esc(nameOf(to))} ${esc(after || '')}${covered(count, stored)}</span><b>${fmt.format(count)}</b></div>`,
      )
      .join('');
  const sidebarIcon = `<svg aria-hidden="true" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
 <rect x="3" y="3" width="18" height="18" rx="2"/><path d="M9 3v18"/><path class="inset" d="m16 15-3-3 3-3"/></svg>`;
  const arrow = `<svg aria-hidden="true" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
 <path d="M12 19 5 12l7-7M19 12H5"/></svg>`;
  shell.innerHTML = `<header id="st-header" class="st-row">
 <div id="st-titlebar">${button('sidebar', t('Toggle sidebar'), sidebarIcon)}
 <span class="st-product"><strong>Litescape</strong><span>${t('Studio')}</span></span>
 ${button('back', t('Go back'), arrow, true)}${button('forward', t('Go forward'), arrow, true)}</div>
 ${button('exit', t('Exit Studio'), `${icon.x}<span class="st-details-label">${t('Details')}</span>`)}
 <div class="st-current"><strong id="st-name"></strong><small role="status" id="st-status"></small></div>
 ${button('undo', t('Undo'), '↶')}${button('redo', t('Redo'), '↷')}${button('inspector', t('Toggle inspector'), icon.panel)}</header>
 <aside id="st-nav">
 ${button('search', t('Search commands'), `${icon.cmd + t('Search')}<kbd>${host.mod} K</kbd>`)}
 <h3>${t('Schematic files')}</h3><div id="st-file"></div>
 <h3>${t('Layers')}</h3><div id="st-modes">${Object.entries(modes)
   .map(([id, label]) => button(id, label))
   .join('')}</div>
 <label class="st-row"><input aria-label="${t('Layer')}" type="range" id="st-layer" min="0" max="${source.size[1] - 1}"><output id="st-height"></output></label>
 <h3>${t('Materials')}</h3><div id="st-list"></div>
 ${button('shortcuts', t('Keyboard shortcuts'), `${t('Keyboard shortcuts')}<kbd>?</kbd>`)}</aside>
 <aside id="st-panel"></aside>
 <dialog id="st-dialog" aria-labelledby="st-title"></dialog>`;
  app.append(shell);
  canvas.parentElement.append(dock);
  canvas.tabIndex = 0;
  app.classList.add('in-studio');
  const header = local('header');
  const titlebar = local('titlebar');
  const back = titlebar.querySelector('[data-action="back"]');
  const forward = titlebar.querySelector('[data-action="forward"]');
  back.title += host.mod === '⌘' ? ' (⌘[)' : ' (Alt+←)';
  forward.title += host.mod === '⌘' ? ' (⌘])' : ' (Alt+→)';
  const titleSize = new ResizeObserver(() => {
    if (!dead) app.style.setProperty('--st-title-width', `${titlebar.offsetWidth + 1}px`);
  });
  titleSize.observe(titlebar);
  window.litescape?.studioTitlebar?.(true);
  const sidebar = header.querySelector('[data-action="sidebar"]');
  const inspector = header.querySelector('[data-action="inspector"]');
  if (getComputedStyle(document.documentElement).getPropertyValue('--mac-inset')) header.classList.add('st-mac');
  sidebar.title += `   ${host.mod} B`;
  sidebar.setAttribute('aria-controls', 'st-nav');
  inspector.setAttribute('aria-controls', 'st-panel');
  function panels(nav, panel) {
    if (!nav && local('nav').contains(document.activeElement)) sidebar.focus({ preventScroll: true });
    if (!panel && local('panel').contains(document.activeElement)) inspector.focus({ preventScroll: true });
    app.classList.toggle('st-fold', !nav);
    app.classList.toggle('st-hide', !panel);
    sidebar.setAttribute('aria-expanded', nav);
    inspector.setAttribute('aria-expanded', panel);
  }
  const navOpen = () => !app.classList.contains('st-fold');
  const panelOpen = () => !app.classList.contains('st-hide');
  const showPanel = () => panels(!width.matches && navOpen(), true);
  const narrow = () => panels(!width.matches, !width.matches);
  narrow();
  width.addEventListener('change', narrow);
  const dialog = local('dialog');
  function modal(label, body) {
    dialog.innerHTML = `<div class="st-row"><strong id="st-title">${esc(label)}</strong>${button('close', t('Close'), icon.x)}</div>${body}`;
    if (!dialog.open) dialog.showModal();
  }
  // Use the viewer's actual visits. A checked copy adds one entry, editing the draft adds none.
  const nav = window.navigation;
  function destination(entry) {
    if (!entry?.sameDocument || !entry.url) return null;
    const file = host.historyFile(new URL(entry.url).hash);
    return file?.id !== source.id ? file : null;
  }
  function historyButtons() {
    const entries = nav.entries();
    const index = nav.currentEntry.index;
    back.disabled = busy || !!pending || !nav.canGoBack || !destination(entries[index - 1]);
    forward.disabled = busy || !!pending || !nav.canGoForward || !destination(entries[index + 1]);
  }
  let previous, restoring, approved;
  function entryChanged(event) {
    if (event.navigationType === 'traverse') previous = event.from;
    historyButtons();
  }
  nav.addEventListener('currententrychange', entryChanged);
  function traverse() {
    if (!previous) return false;
    const from = previous;
    previous = null;
    const entry = nav.currentEntry;
    if (entry.key === restoring) {
      restoring = null;
      return true;
    }
    const file = destination(entry);
    const blocked = busy || pending || dialog.open || host.replacing();
    const confirm = session.stored && !receipt && approved !== entry.key;
    approved = null;
    if (file && !blocked && !confirm) {
      host.leave(file, { resume: true });
      return true;
    }
    // Native keys and mouse buttons have already moved the cursor. Return without replacing
    // either entry, so Cancel keeps the draft and Forward still reaches the same file.
    restoring = from.key;
    nav.traverseTo(from.key);
    if (file && !blocked && confirm)
      askDiscard(() => {
        approved = entry.key;
        nav.traverseTo(entry.key);
      });
    return true;
  }
  function feedback() {
    if (busy || lookup) return [t('Loading…'), ''];
    if (attempt === 'failed') return [t('Save failed'), 'error'];
    if (attempt === 'display') return [t("Couldn't load this view"), 'error'];
    if (stale) return [t('This file changed since you opened it'), 'error'];
    if (pending) return [t('Preview'), ''];
    if (session.comparing) return [t('Original view'), ''];
    if (attempt === 'canceled') return [t('Save canceled'), ''];
    if (receipt) return [t('Saved as a new file'), 'saved'];
    return [session.stored ? t('Unsaved changes') : '', ''];
  }
  function render() {
    if (dead) return;
    const s = state(),
      m = material();
    historyButtons();
    const focus = document.activeElement?.dataset.action;
    const name = local('name');
    name.textContent = name.title = `${host.file()}.litematic`;
    local('file').innerHTML =
      `${icon.placement}<span>${file()}<small>${source.size.join(' × ')} · ${amount(S.data.nonAir)}</small></span>`;
    const status = local('status');
    const [message, tone] = feedback();
    status.textContent = message;
    status.dataset.tone = tone;
    for (const id of ['undo', 'redo'])
      shell.querySelector(`[data-action="${id}"]`).disabled = busy || !(id === 'undo' ? s.canUndo : s.canRedo);
    for (const b of local('modes').children) b.setAttribute('aria-pressed', b.dataset.action === S.layerMode);
    local('layer').disabled = !!pending || busy;
    local('modes').inert = local('list').inert = !!pending || busy;
    local('layer').value = S.layerY;
    local('height').textContent = `Y ${source.origin[1] + S.layerY}`;
    const list = local('list');
    if (rendered !== materials) {
      list.innerHTML = materials
        .map(
          (m) =>
            `<button type="button" data-index="${session.occupiedIndex(m)}">${image(m)}<span>${esc(m.name)}</span><small>${fmt.format(m.cells)}</small></button>`,
        )
        .join('');
      rendered = materials;
    }
    list.querySelector('[aria-pressed=true]')?.setAttribute('aria-pressed', false);
    if (m && !pending)
      list.querySelector(`[data-index="${session.occupiedIndex(m)}"]`)?.setAttribute('aria-pressed', true);
    const [a, b] = S.measure;
    const details =
      anchor && !s.original && !pending?.offset && !pending?.plan.erase
        ? `<small>${t('Both ends included')} · ${scope.min.map((v, i) => v + source.origin[i]).join(', ')} → ${scope.max.map((v, i) => v + source.origin[i]).join(', ')}</small>`
        : '';
    const selection = pending
      ? `<strong>${esc(s.pending)}</strong><small>${esc(s.summary)}</small>${details}
      ${button('apply', t('Apply'), null, busy || !s.canApply)}${button('cancel', t('Cancel'), null, busy)}`
      : `${m ? `<div class="st-row">${image(m)}<span>${esc(m.name)}<small>${amount(m.cells)}</small></span></div>` : t('Select material')}
      <small>${esc(s.summary || t('Select a block'))}</small>${details}
      ${selectionWarning ? `<strong role="alert">${esc(t(selectionWarning))}</strong>` : ''}
      ${anchor && !s.original ? button('corner', t('Opposite corner'), `${t('Opposite corner')}<kbd>Shift + Enter</kbd>`, busy || measuring) : ''}
      ${s.whole ? '' : button('whole', t('Whole build'), null, busy || s.original)}
      ${s.canMove ? button('move', t('Move'), `${t('Move')}<kbd>T</kbd>`, busy) : ''}
      ${s.canErase ? button('erase', t('Erase'), null, busy) : ''}
      ${button('replace', t('Replace material'), `${icon.swap + t('Replace material')}<kbd>R</kbd>`, busy || s.original || !s.canReplace)}
      ${s.whole && matches ? `<small>${t('All matching blocks, including {n} hidden', { n: matches.hidden })}</small>` : ''}`;
    local('panel').innerHTML =
      `<section><h3 class="st-row">${pending ? t('Preview') : t('Selection')}${scope && !s.original && !pending ? button('deselect', t('Clear selection'), icon.x, busy) : ''}</h3>
      ${selection}</section>
  ${
    a
      ? `<section><h3 class="st-row">${t('Measure')}${button('clear', t('Clear measurement'), icon.x)}</h3>
   ${b ? `<strong>${blockSpan(a, b).size.join(' × ')}</strong><small>${t('Both ends included')}</small>` : ''}
   <small>${t('From')}　${a.join(', ')}</small>${b ? `<small>${t('To')}　${b.join(', ')}</small>` : ''}</section>`
      : ''
  }
  <section><h3>${summary()}</h3>${delta() || `<small>${t('No changes to save')}</small>`}
  ${receipt ? `<small>${t('Last checked copy')}</small><strong>${esc(receipt.name)}</strong>${button('reopen', t('Open checked copy'), icon.check + t('Open checked copy'), busy || !!pending || s.original)}` : ''}
  ${button('review', t('Review copy'), `${icon.download + t('Review copy')}<kbd>${host.mod} S</kbd>`, busy || !s.canSave)}</section>`;
    if (focus && !shell.contains(document.activeElement))
      local('panel').querySelector(`[data-action="${focus}"]`)?.focus({ preventScroll: true });
    tools?.render();
  }
  indexView();
  tools = studioTools({
    root: dock,
    canvas,
    state,
    action,
    occupied,
    t,
    preview: (at) => host.preview(pending ? null : at, measuring),
    start: () => (first.get(material()?.n) || first.values().next().value)?.map((v, i) => v + source.origin[i]),
  });
  render();
  canvas.focus({ preventScroll: true });

  function currentFile() {
    const active = session,
      rev = session.revision;
    return () =>
      !dead && active === session && rev === session.revision && S.raw.data === source && S.desc.id === source.id;
  }
  async function run(fn) {
    if (dead || busy) return;
    // Disabling the history buttons during a redraw blurs the one just clicked.
    const historyButton = header.querySelector('[data-action="undo"]:focus, [data-action="redo"]:focus');
    busy = true;
    const current = currentFile();
    render();
    try {
      await fn(current);
    } catch (error) {
      if (!dead) host.error(Object.hasOwn(localLabels, error.message) ? Error(t(error.message)) : error);
    } finally {
      busy = false;
      render();
      if (historyButton && !dead && document.activeElement === document.body) {
        const target = historyButton.disabled
          ? header.querySelector('[data-action="undo"]:enabled, [data-action="redo"]:enabled')
          : historyButton;
        (target || canvas).focus({ preventScroll: true });
      }
    }
  }
  async function update(change) {
    const carried = session.carried;
    if (!(await session.preview(change, host.draw))) return;
    selectionWarning = null;
    // In overlapping moves even a still-occupied anchor can now be a different block.
    if (carried !== session.carried) {
      selectScope(null);
      tools.hover(null);
    }
    if (change !== session.compare) {
      receipt = null;
      attempt = null;
    }
    indexView();
    host.grid(grid);
  }
  function focusCanvas() {
    if (width.matches) panels(false, false);
    canvas.focus({ preventScroll: true });
  }
  async function cancelPreview() {
    const old = pending;
    if (!old) return;
    invalidate();
    if (old.offset) host.bounds(scope);
    // Keep Cancel available if the restored mesh fails. The old preview can never be applied.
    await host.draw(session.view());
    if (dead || pending !== old) return;
    pending = null;
    selected = old.selected;
    if (scope.kind === 'all') selectScope(null);
    indexView();
    host.grid(grid);
    focusCanvas();
  }
  async function applyPreview() {
    const old = pending;
    try {
      if (!(await old.request.apply(old.plan))) throw Error(t('This file changed since you opened it'));
    } catch (error) {
      if (!dead && pending === old) await cancelPreview();
      throw error;
    }
    pending = null;
    if (scope.kind === 'all') selectScope(null);
    receipt = attempt = null;
    if (old.plan.erase) {
      selectScope(null);
      tools.hover(null);
      selected = session.occupiedIndex(materials[0]);
    } else if (old.offset) {
      const next = anchor.map((v, i) => v + old.offset[i]);
      selectScope(old.plan.destination, next);
      selected = blockXYZ(S.data.sec, ...xyz(next));
      tools.hover(next);
    } else {
      if (chosen) chosen = old.to;
      selected = session.occupiedIndex(S.data.mats.find((m) => m.n === old.to));
    }
    indexView();
    focusCanvas();
  }
  async function previewPlan(plan, request, to, offset) {
    if (!plan) return;
    try {
      if (plan.check) {
        const { id, modified, revision } = source;
        const result = await api(
          `api/file/move?id=${encodeURIComponent(id)}&modified=${encodeURIComponent(modified)}`,
          {
            method: 'POST',
            body: JSON.stringify({ studio: true, revision, states: [], ...plan.check() }),
          },
        );
        if (!result.ok || !request.live() || (plan.erase && !state().canErase)) {
          session.cancelPlan();
          return;
        }
      }
      pending = { plan, to, selected, material: material(), request, offset };
      if (offset) host.bounds(plan.destination);
      await host.draw(plan.view());
    } catch (error) {
      session.cancelPlan();
      pending = null;
      if (offset && !dead) host.bounds(scope);
      throw error;
    }
    if (dead) return;
    if (!request.live()) return cancelPreview();
    indexView();
    host.grid(grid);
    focusCanvas();
  }
  function selectionRequest(eligible = () => true) {
    const current = currentFile();
    const ticket = generation;
    return replacementRequest(
      host,
      session,
      source,
      scope,
      () => current() && !stale && generation === ticket && eligible(),
    );
  }
  function moveDialog() {
    const request = selectionRequest();
    const fields = ['X', 'Y', 'Z']
      .map((axis) => `<label>${axis}<input type="number" required step="1" name="${axis}" value="0"></label>`)
      .join('');
    modal(
      t('Move'),
      `<form id="st-move"><p>${t('Offset all selected blocks, including hidden layers.')}</p>
        <div class="st-row">${fields}</div>
        <div class="st-row">${button('close', t('Cancel'))}<button type="submit">${t('Preview')}</button></div>
      </form>`,
    );
    const form = local('move');
    form.elements.X.focus();
    form.elements.X.select();
    form.onsubmit = (e) => {
      e.preventDefault();
      if (!dialog.open || busy) return;
      const offset = ['X', 'Y', 'Z'].map((axis) => form.elements[axis].valueAsNumber);
      dialog.close();
      focusCanvas();
      return run(() => {
        if (!request.live()) throw Error(t('This file changed since you opened it'));
        return previewPlan(session.move(scope, offset), request, null, offset);
      });
    };
  }
  let discard;
  function askDiscard(proceed) {
    discard = proceed;
    modal(t('Unsaved changes'), button('close', t('Cancel')) + button('discard', t('Discard changes')));
  }
  function leave(next) {
    if (pending) return host.leave(next, { reload: true });
    if (next || !S.vis || !session.stored || session.comparing) return host.leave(next);
    return run(async () => {
      await host.draw(session.view(true));
      host.leave();
    });
  }
  function action(id, value) {
    if (id === 'close') return dialog.close();
    if (busy || dead) return;
    if (lookup && !['fit', 'zoom', 'grid', 'sidebar', 'inspector', 'all', 'below', 'single'].includes(id)) invalidate();
    if (id === 'exit') {
      // Cancel invalidates the plan before drawing. If that draw failed, Details can
      // still discard the draft without trying to render it again.
      if (pending?.request.live()) return run(cancelPreview).then(() => action(id, value));
      if (session.stored && !receipt) return askDiscard(() => leave(value));
      return leave(value);
    }
    if (id === 'discard') {
      dialog.close();
      return discard();
    }
    const s = state();
    if (pending) {
      if (id === 'apply' && s.canApply) return run(applyPreview);
      if (id === 'cancel') return run(cancelPreview);
      if (id === 'select' || id === 'extend')
        return run(cancelPreview).then(() => {
          if (!pending) return action(id, value);
        });
      if (!['fit', 'zoom', 'grid', 'sidebar', 'inspector'].includes(id)) return;
    }
    switch (id) {
      case 'back':
        return history.back();
      case 'forward':
        return history.forward();
      case 'sidebar':
        panels(!navOpen(), !width.matches && panelOpen());
        break;
      case 'inspector':
        panels(!width.matches && navOpen(), !panelOpen());
        break;
      case 'shortcuts':
        return modal(
          t('Keyboard shortcuts'),
          tools
            .commands()
            .map((c) => `<div class="st-row">${esc(c.title)}<kbd>${esc(c.key || '')}</kbd></div>`)
            .join(''),
        );
      case 'search':
        return host.search();
      case 'fit':
        host.fit();
        zoomBase = host.scale();
        break;
      case 'grid':
        grid = !grid;
        host.grid(grid);
        break;
      case 'zoom':
        host.zoom(value);
        break;
      case 'all':
      case 'single':
      case 'below':
        host.layer(id);
        break;
      case 'deselect':
        selectScope(null);
        focusCanvas();
        break;
      case 'corner':
        if (!anchor || s.original || measuring) return;
        extending = !extending;
        tools.hover(anchor);
        focusCanvas();
        break;
      case 'whole':
      case 'extend':
      case 'select': {
        if (s.original) return;
        extending = false;
        if (id === 'select' && !value && s.whole) selectScope(null);
        if (id === 'whole') {
          selectScope({ kind: 'all' });
          focusCanvas();
        } else if (value) {
          const a = id === 'extend' ? anchor : value;
          const box = a && selectionBox(xyz(a), xyz(value), source.size);
          if (!box || !occupied(value)) return;
          if (id === 'select') selected = blockXYZ(S.data.sec, ...xyz(value));
          selectScope(box, a);
        }
        measuring = false;
        if (S.measure.length === 1) S.measure = [];
        host.measure(false);
        break;
      }
      case 'measure':
      case 'clear':
        extending = false;
        measuring = id === 'measure' && !measuring;
        tools.hover(null);
        S.measure = [];
        host.measure(measuring);
        break;
      case 'endpoint':
        if (!measuring) return;
        host.endpoint(value);
        measuring = S.measure.length === 1;
        if (!measuring) host.measure(false);
        break;
      case 'move':
        if (s.canMove) return moveDialog();
        return;
      case 'erase':
        if (!s.canErase) return;
        // Disabling the clicked tool during preflight would otherwise strand keyboard focus on the page.
        focusCanvas();
        selectionWarning = null;
        return run(async () => {
          // The preview itself removes the block, so only the original visibility can qualify it for Apply.
          const original = matches;
          const request = selectionRequest(() => canErase(scope, original, host.layerRange()));
          try {
            await previewPlan(session.erase(scope), request);
          } catch (error) {
            if (!request.live()) return;
            if (error.status === 409 || error.message === 'This file has overlapping regions.')
              warnSelection(error.message, document.activeElement === canvas);
            else throw error;
          }
        });
      case 'replace':
        if (s.canReplace && !s.original) {
          const opener = document.activeElement;
          const ticket = generation;
          return run((current) =>
            host.picker(material().n, opener, () => current() && !stale && generation === ticket),
          );
        }
        return;
      case 'undo':
      case 'redo':
      case 'compare':
        return run(() => update(session[id]));
      case 'review':
        if (!s.canSave) return;
        return modal(
          t('Review copy'),
          `<p>${file()} · ${source.size.join(' × ')}</p><strong>${summary()}</strong>${session.changes.length > 1 ? covered(session.total, session.stored) : ''}${delta()}<p>${t('The file you opened is unchanged.')}</p><p>${t('Notes stay here and are not included in the copy.')}</p>${button('save', t('Save a copy…'))}`,
        );
      case 'save':
        dialog.close();
        if (!s.canSave) return;
        return run(async (current) => {
          let result;
          try {
            result = await saveStudio(api, source, session);
          } catch (error) {
            if (current()) attempt = 'failed';
            throw error;
          }
          if (!current() || stale) return;
          attempt = result ? 'saved' : 'canceled';
          if (!result) return;
          receipt = result;
          modal(
            t('Saved as a new file'),
            `<p>${esc(receipt.name)}</p><p>${icon.check} ${t('Size and blocks checked on save')}</p>${button('reopen', t('Open checked copy'))}`,
          );
        });
      case 'reopen': {
        if (!receipt || s.original) return;
        // Consume this receipt before any read. Failed or superseded reads leave the draft editable.
        const checked = receipt;
        attempt = null;
        receipt = null;
        dialog.close();
        dialog.replaceChildren();
        return run(async (current) => {
          const copy = await readStudioCopy(api, host.sectionsOf, checked, current, t);
          if (!copy || !current()) return;
          const n = material()?.n;
          const result = await host.draw(copy.data, copy.listing);
          if (result?.displayError) {
            if (current() && !stale && S.vis) {
              receipt = checked;
              attempt = 'display';
              showPanel();
              // The live status already reports the failure. A sticky toast would cover Retry.
              return;
            }
            throw result.displayError;
          }
          if (dead) return;
          source = S.raw.data;
          session = studioSession(source);
          selectScope(null);
          tools.hover(null);
          stale = false;
          selected = session.occupiedIndex(S.data.mats.find((m) => m.n === n));
          indexView();
          host.grid(grid);
        });
      }
    }
    render();
  }
  function choose(i) {
    if (busy || pending || session.comparing) return;
    invalidate();
    selected = i;
    chosen = anchor ? material()?.n : null;
    recount();
    showPanel();
    render();
  }
  shell.onclick = (e) => {
    const b = e.target.closest('button');
    if (!b || b.type === 'submit') return;
    if (b.dataset.index) choose(+b.dataset.index);
    else action(b.dataset.action);
  };
  local('layer').oninput = (e) => {
    if (busy || pending) return;
    host.layer(S.layerMode === 'below' ? 'below' : 'single', +e.target.value);
    render();
  };
  return {
    tools,
    traverse,
    render,
    action,
    commands: () =>
      pending || busy
        ? tools.commands()
        : [
            ...tools.commands(),
            ...Object.entries(modes).map(([id, label]) => ({
              title: `${t('Layers')} · ${label}`,
              run: () => action(id),
            })),
            ...(session.comparing
              ? []
              : materials.map((m) => ({
                  title: m.name,
                  sub: m.n,
                  material: m.n,
                  run: () => choose(session.occupiedIndex(m)),
                }))),
          ],
    async replace(from, to) {
      if (busy || dead || !state().canReplace || material().n !== from) return;
      const request = selectionRequest();
      // Let a new canvas pick supersede slow catalog lookups. Only mesh work is serialized.
      lookup = request;
      selectionWarning = null;
      focusCanvas();
      render();
      let plan;
      try {
        plan = await request.plan(from, to);
      } catch (error) {
        if (lookup === request && request.live()) {
          if (error.message === selectBothHalves) warnSelection(error.message);
          else host.error(Error(t(error.message)));
        }
      }
      if (lookup !== request) return;
      lookup = null;
      if (!plan || !request.live()) return render();
      return run(() => previewPlan(plan, request, to));
    },
    changed() {
      indexView();
      host.grid(grid);
      render();
    },
    poll() {
      const changed = !S.api.files.some((f) => f.id === source.id && f.modified === source.modified);
      if (changed !== stale) {
        stale = changed;
        invalidate();
        if (stale && pending && !busy) return run(cancelPreview);
        render();
      }
    },
    destroy() {
      dead = true;
      session.cancelPlan();
      nav.removeEventListener('currententrychange', entryChanged);
      titleSize.disconnect();
      app.style.removeProperty('--st-title-width');
      window.litescape?.studioTitlebar?.(false);
      dialog.close();
      tools.destroy();
      shell.remove();
      dock.remove();
      app.classList.remove('in-studio', 'st-fold', 'st-hide');
      width.removeEventListener('change', narrow);
      if (baseTab === null) canvas.removeAttribute('tabindex');
      else canvas.tabIndex = baseTab;
      host.grid(true);
    },
  };
}
