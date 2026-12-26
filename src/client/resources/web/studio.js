// The shell owns the draft. The viewer keeps its camera, canvas, live section data and native picker.
import { fmt, t } from './i18n.js';
import { blockSpan } from './picking.js';
import { blockXYZ, eachBlock, slotXYZ } from './sections.js';
import { readStudioCopy, saveStudio } from './studio-copy.js';
import { studioSession } from './studio-session.js';
import { studioTools } from './studio-tools.js';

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
    visible,
    zoomBase = host.scale(),
    grid = true;
  const material = () => S.data.mats[S.data.palette[selected]?.mid];
  const xyz = (at) => at.map((v, i) => v - source.origin[i]);
  const occupied = (at) => {
    const p = xyz(at);
    return p.every((v, i) => v >= 0 && v < source.size[i]) && !!S.vis?.[slotXYZ(source.sec, ...p)];
  };
  let indexed, rendered;
  function indexView() {
    const d = S.data;
    if (indexed !== d.mats) {
      indexed = d.mats;
      materials = d.mats.filter((m) => m.cells).sort((a, b) => b.cells - a.cells);
      if (!material()?.cells)
        selected = session.occupiedIndex(materials.find((m) => m === d.mats[S.iso]) || materials[0]);
    }
    first = new Map();
    visible = new Map();
    if (!S.vis) return;
    eachBlock(d.sec, (_, p, k, x, y, z) => {
      if (!S.vis?.[k]) return;
      const n = d.palette[p]?.n;
      const prev = first.get(n);
      if (!prev || z > prev[2] || (z === prev[2] && (x < prev[0] || (x === prev[0] && y > prev[1]))))
        first.set(n, [x, y, z]);
      visible.set(n, (visible.get(n) || 0) + 1);
    });
  }
  const state = () => ({
    origin: source.origin,
    size: source.size,
    points: S.measure,
    measuring,
    grid,
    busy,
    selected: material()?.name,
    zoom: host.scale() / zoomBase,
    replacing: host.replacing(),
    original: session.comparing,
    canCompare: !!session.total,
    canReplace: !!material() && !stale && !!S.vis,
    canSave: !busy && !!session.states.length && !stale && !!S.vis,
    canUndo: session.canUndo,
    canRedo: session.canRedo,
  });
  const file = () => `${esc(host.file())}.litematic`;
  const amount = (n) => t('{n} blocks', { n });
  const summary = () => t('{n} of {total} block positions changed', { n: session.total, total: S.data.nonAir });
  const covered = (count, stored) =>
    stored > count
      ? `<small>${t('{n} edits in the file, including {covered} covered by other regions', { n: stored, covered: stored - count })}</small>`
      : '';
  const delta = () =>
    session.changes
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
    back.disabled = busy || !nav.canGoBack || !destination(entries[index - 1]);
    forward.disabled = busy || !nav.canGoForward || !destination(entries[index + 1]);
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
    const blocked = busy || dialog.open || host.replacing();
    const confirm = session.stored && !receipt && approved !== entry.key;
    approved = null;
    if (file && !blocked && !confirm) {
      host.leave(file, true);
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
    if (busy) return [t('Loading…'), ''];
    if (attempt === 'failed') return [t('Save failed'), 'error'];
    if (attempt === 'display') return [t("Couldn't load this view"), 'error'];
    if (stale) return [t('This file changed since you opened it'), 'error'];
    if (session.comparing) return [t('Original view'), ''];
    if (attempt === 'canceled') return [t('Save canceled'), ''];
    if (receipt) return [t('Saved as a new file'), 'saved'];
    return [session.stored ? t('Unsaved changes') : '', ''];
  }
  function render() {
    if (dead) return;
    const s = state(),
      m = material(),
      n = visible.get(m?.n) || 0;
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
    if (m) list.querySelector(`[data-index="${session.occupiedIndex(m)}"]`)?.setAttribute('aria-pressed', true);
    const [a, b] = S.measure;
    local('panel').innerHTML = `<section><h3>${t('Selection')}</h3>
  ${
    m
      ? `<div class="st-row">${image(m)}<span>${esc(m.name)}<small>${amount(m.cells)}</small></span></div>
  ${button('replace', t('Replace material'), `${icon.swap + t('Replace material')}<kbd>R</kbd>`, busy || s.original || !s.canReplace)}
  <small>${t('All matching blocks, including {n} hidden', { n: m.cells - n })}</small>`
      : t('Select material')
  }</section>
  ${
    a
      ? `<section><h3 class="st-row">${t('Measure')}${button('clear', t('Clear measurement'), icon.x)}</h3>
   ${b ? `<strong>${blockSpan(a, b).size.join(' × ')}</strong><small>${t('Both ends included')}</small>` : ''}
   <small>${t('From')}　${a.join(', ')}</small>${b ? `<small>${t('To')}　${b.join(', ')}</small>` : ''}</section>`
      : ''
  }
  <section><h3>${summary()}</h3>${delta() || `<small>${t('No changes to save')}</small>`}
  ${receipt ? `<small>${t('Last checked copy')}</small><strong>${esc(receipt.name)}</strong>${button('reopen', t('Open checked copy'), icon.check + t('Open checked copy'), busy || s.original)}` : ''}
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
    preview: (at) => host.preview(at, measuring),
    start: () => (first.get(material()?.n) || first.values().next().value)?.map((v, i) => v + source.origin[i]),
  });
  render();
  canvas.focus({ preventScroll: true });

  async function run(fn) {
    if (dead || busy) return;
    // Disabling the history buttons during a redraw blurs the one just clicked.
    const historyButton = header.querySelector('[data-action="undo"]:focus, [data-action="redo"]:focus');
    busy = true;
    const active = session,
      rev = session.revision;
    const current = () =>
      !dead && active === session && rev === session.revision && S.raw.data === source && S.desc.id === source.id;
    render();
    try {
      await fn(current);
    } catch (error) {
      if (!dead) host.error(error);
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
    if (!(await session.preview(change, host.draw))) return;
    if (change !== session.compare) {
      receipt = null;
      attempt = null;
    }
    indexView();
    host.grid(grid);
  }
  let discard;
  function askDiscard(proceed) {
    discard = proceed;
    modal(t('Unsaved changes'), button('close', t('Cancel')) + button('discard', t('Discard changes')));
  }
  function leave(next) {
    if (next || !S.vis || !session.stored || session.comparing) return host.leave(next);
    return run(async () => {
      await host.draw(session.view(true));
      host.leave();
    });
  }
  function action(id, value) {
    if (id === 'close') return dialog.close();
    if (busy || dead) return;
    const s = state();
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
      case 'select':
        if (value) selected = blockXYZ(source.sec, ...xyz(value));
        measuring = false;
        if (S.measure.length === 1) S.measure = [];
        host.measure(false);
        break;
      case 'measure':
      case 'clear':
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
      case 'replace':
        if (s.canReplace && !s.original) {
          const opener = document.activeElement;
          return run(() => host.picker(material().n, opener));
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
          stale = false;
          selected = session.occupiedIndex(S.data.mats.find((m) => m.n === n));
          indexView();
          host.grid(grid);
        });
      }
      case 'exit':
        if (session.stored && !receipt) return askDiscard(() => leave(value));
        return leave(value);
      case 'discard':
        dialog.close();
        return discard();
    }
    render();
  }
  function choose(i) {
    if (busy || session.comparing) return;
    selected = i;
    showPanel();
    render();
  }
  shell.onclick = (e) => {
    const b = e.target.closest('button');
    if (!b) return;
    if (b.dataset.index) choose(+b.dataset.index);
    else action(b.dataset.action);
  };
  local('layer').oninput = (e) => {
    if (busy) return;
    host.layer(S.layerMode === 'below' ? 'below' : 'single', +e.target.value);
    render();
  };
  return {
    tools,
    traverse,
    render,
    action,
    commands: () => [
      ...tools.commands(),
      ...Object.entries(modes).map(([id, label]) => ({ title: `${t('Layers')} · ${label}`, run: () => action(id) })),
      ...(session.comparing
        ? []
        : materials.map((m) => ({ title: m.name, sub: m.n, run: () => choose(session.occupiedIndex(m)) }))),
    ],
    replace: (from, to) =>
      run(async (current) => {
        const info = await host.blockInfo(to);
        if (current() && !stale) await update(() => session.replace(from, to, new Map([[to, info]])));
      }),
    changed() {
      indexView();
      host.grid(grid);
      render();
    },
    poll() {
      const changed = !S.api.files.some((f) => f.id === source.id && f.modified === source.modified);
      if (changed !== stale) {
        stale = changed;
        render();
      }
    },
    destroy() {
      dead = true;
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
