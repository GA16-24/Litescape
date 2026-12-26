// The instance list on the waiting page. window.litescape comes from preload.cjs.

import { lang, t, translateDom, use } from './i18n.js';
import { setupUpdateButton } from './update-button.js';

await use(await window.litescape.lang());
translateDom(document.documentElement);
if (document.documentElement.dataset) document.documentElement.dataset.dropLabel = t('Drop schematic files to open');

const list = document.getElementById('list');
const summary = document.getElementById('summary');
const error = document.getElementById('error');

const NAMES = { 'fabric-api': 'Fabric API', malilib: 'MaLiLib', litematica: 'Litematica' };

function el(tag, props = {}, ...children) {
  const node = Object.assign(document.createElement(tag), props);
  node.append(...children);
  return node;
}

function note(text, warn) {
  return el('p', { className: warn ? 'note warn' : 'note' }, text);
}

function row(i, duplicate) {
  const meta = [i.launcher, i.mc && `Minecraft ${i.mc}`, i.loader, !i.blocker && i.mod && t('Compatible')]
    .filter(Boolean)
    .join(' · ');
  const info = el('div', {}, el('div', { className: 'name' }, i.name), el('div', { className: 'meta' }, meta));
  if (duplicate) info.append(note([i.dir, i.versionId].filter(Boolean).join(' · ')));
  const shared = t('These profiles share a mods folder. Changes affect all of them.');
  if (i.shared) info.append(note(shared, true));
  const change = (action) => {
    if (!i.shared || window.confirm(shared)) act(action, i.key);
  };
  if (i.installed) info.append(note(t('Litescape {version} installed', { version: i.installed })));
  const actions = [];
  if (i.blocker) {
    info.append(note(i.blocker, true));
  } else {
    const missing = new Intl.ListFormat(lang).format(i.missing.map((d) => NAMES[d]));
    if (i.mod && (!i.installed || i.update || (i.installed === i.mod.version && missing))) {
      const label = !i.installed
        ? t('Install')
        : i.installed !== i.mod.version
          ? t('Install {version}', { version: i.mod.version })
          : t('Add missing mods');
      if (missing) {
        const vars = { mods: missing, action: label, n: i.missing.length };
        info.append(note(t('Missing {mods}. “{action}” downloads them from Modrinth.', vars), true));
      }
      actions.push(el('button', { type: 'button', onclick: () => change('install') }, label));
    } else if (missing) {
      info.append(note(t('Add {mods} manually from Modrinth.', { mods: missing }), true));
    }
  }
  if (i.installed && !i.unsafe && !(i.shared && i.blocker))
    actions.push(el('button', { type: 'button', onclick: () => change('uninstall') }, t('Remove')));
  return el('li', {}, info, ...actions);
}

let last = [];
function render({ mod, instances, searched }) {
  const notice = document.getElementById('searched');
  const previous = new Set(last.map((i) => i.key));
  if (instances.some((i) => !previous.has(i.key))) notice.textContent = '';
  else if (searched) notice.textContent = t('No new instances found in this library.');
  last = instances;
  const ready = instances.filter((i) => !i.blocker).length;
  summary.textContent = !mod
    ? t('This build of the app has no mod to install.')
    : instances.length === 0
      ? t('No Minecraft instances found.')
      : t('Litescape {version} works with {ready} of the {n} instances found.', {
          version: mod.version,
          ready,
          n: instances.length,
        });
  const names = new Map();
  for (const i of instances) names.set(i.name, (names.get(i.name) ?? 0) + 1);
  list.replaceChildren(...instances.map((i) => row(i, names.get(i.name) > 1)));
}

function formatError(e) {
  const message = e.message.replace(/^Error invoking remote method '[^']+': (Error: )?/, '');
  return {
    message,
    formatted: /[.。]$/.test(message) ? message : t('{error}.', { error: message }),
  };
}

let busy = false;
async function act(action, arg) {
  if (busy) return; // the window got the focus back during an install
  busy = true;
  if (action !== 'instances') {
    error.textContent = '';
    document.getElementById('searched').textContent = '';
  }
  for (const b of document.querySelectorAll('#installer button')) b.disabled = true;
  const before = summary.textContent;
  if (action === 'searchLibrary' || action === 'addFolder') summary.textContent = t('Looking for Minecraft instances…');
  else if (action !== 'instances') summary.textContent = t('Working… Downloads can take a minute.');
  try {
    render(await window.litescape[action](arg));
    loadSchematics();
    if (error.textContent === t('The instance changed. Check the list and try again.')) error.textContent = '';
  } catch (e) {
    summary.textContent = before;
    const { message, formatted } = formatError(e);
    if (message === t('The instance changed. Check the list and try again.')) {
      try {
        render(await window.litescape.instances());
      } catch {
        list.replaceChildren();
      }
    }
    // Windows locks a loaded jar, so a file error usually means the game is still running.
    error.textContent = /^E[A-Z]+:/.test(message)
      ? t('{error}. If Minecraft is running in that instance, close it and try again.', { error: message })
      : formatted;
    error.scrollIntoView({ block: 'nearest' }); // it's below the list
  } finally {
    busy = false;
    for (const b of document.querySelectorAll('#installer button')) b.disabled = false;
  }
}

const INITIAL_SCHEMATICS = 5;
let schematics = { recent: [], local: [] };
let showAllRecent = false;
let showAllLocal = false;
let openingSchematic = false;

const formatDate = (ms) => {
  if (!Number.isFinite(ms)) return '';
  try {
    return new Intl.DateTimeFormat(lang, { dateStyle: 'medium' }).format(new Date(ms));
  } catch {
    return '';
  }
};

function schematicRow(item) {
  const meta = [item.folder, formatDate(item.modified)].filter(Boolean).join(' · ');
  const button = el(
    'button',
    {
      type: 'button',
      className: 'schematic',
      disabled: openingSchematic,
      onclick: () => openSavedSchematic(item.id),
    },
    el('span', { className: 'name' }, item.name),
    ...(meta ? [el('span', { className: 'meta' }, meta)] : []),
    el('span', { className: 'chevron', ariaHidden: 'true' }, '›'),
  );
  return el('li', {}, button);
}

function renderSchematicGroup(groupEl, listEl, moreEl, items, expanded, toggle) {
  if (!groupEl || !listEl || !moreEl) return;
  groupEl.hidden = items.length === 0;
  const visible = expanded ? items : items.slice(0, INITIAL_SCHEMATICS);
  listEl.replaceChildren(...visible.map(schematicRow));
  moreEl.hidden = items.length <= INITIAL_SCHEMATICS;
  if (!moreEl.hidden) {
    moreEl.textContent = expanded ? t('Show fewer') : t('Show all ({n})', { n: items.length });
    moreEl.onclick = toggle;
  }
}

function renderSchematics() {
  const section = document.getElementById('schematics');
  if (!section) return;
  const hasError = Boolean(document.getElementById('schematics-error')?.textContent);
  section.hidden = schematics.recent.length === 0 && schematics.local.length === 0 && !hasError;
  renderSchematicGroup(
    document.getElementById('recent-group'),
    document.getElementById('recent-list'),
    document.getElementById('recent-more'),
    schematics.recent,
    showAllRecent,
    () => {
      showAllRecent = !showAllRecent;
      renderSchematics();
    },
  );
  renderSchematicGroup(
    document.getElementById('local-group'),
    document.getElementById('local-list'),
    document.getElementById('local-more'),
    schematics.local,
    showAllLocal,
    () => {
      showAllLocal = !showAllLocal;
      renderSchematics();
    },
  );
}

function setSchematicsDisabled(disabled) {
  for (const b of document.querySelectorAll('#schematics .schematic')) b.disabled = disabled;
}

async function loadSchematics() {
  if (!window.litescapeHome?.schematics) return;
  try {
    const data = await window.litescapeHome.schematics();
    compare.hidden = !data.canCompare;
    schematics = {
      recent: Array.isArray(data?.recent) ? data.recent : [],
      local: Array.isArray(data?.local) ? data.local : [],
    };
    renderSchematics();
  } catch {}
}

async function openSavedSchematic(id) {
  if (openingSchematic || !window.litescapeHome?.openSchematicId) return;
  openingSchematic = true;
  const errEl = document.getElementById('schematics-error');
  if (errEl) errEl.textContent = '';
  setSchematicsDisabled(true);
  try {
    const res = await window.litescapeHome.openSchematicId(id);
    if (res?.missing && errEl) errEl.textContent = t('That schematic file is gone.');
  } catch (e) {
    if (errEl) errEl.textContent = formatError(e).formatted;
  } finally {
    openingSchematic = false;
    setSchematicsDisabled(false);
    await loadSchematics();
    renderSchematics();
  }
}

document.getElementById('open').onclick = async () => {
  const errEl = document.getElementById('schematics-error');
  if (errEl) errEl.textContent = '';
  await window.litescape.openSchematic();
  await loadSchematics();
};
const compare = document.getElementById('compare');
compare.onclick = async () => {
  compare.disabled = true;
  try {
    await window.litescape.compareSchematics();
  } finally {
    compare.disabled = false;
  }
};
document.getElementById('create').onclick = () => act('createInstance');
document.getElementById('search').onclick = () => act('searchLibrary');
document.getElementById('add').onclick = () => act('addFolder');
document.getElementById('server').onclick = () => window.litescape.openServer();
document.getElementById('farm').onclick = () => window.litescape.openFarm();
setupUpdateButton(window.litescape, document);
window.addEventListener('focus', () => {
  if (busy) loadSchematics();
  else act('instances');
});
loadSchematics();
act('instances');
