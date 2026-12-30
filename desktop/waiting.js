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
const ICONS = 'instance-icons.svg';

function el(tag, props = {}, ...children) {
  const node = Object.assign(document.createElement(tag), props);
  node.append(...children);
  return node;
}

function note(text, warn) {
  return el('p', { className: warn ? 'note warn' : 'note' }, text);
}

function distinction(i, peers) {
  if (peers.length < 2) return '';
  const parts = i.dir.split(/[\\/]/).filter(Boolean);
  const others = peers.filter((p) => p !== i);
  const same = others.filter((p) => p.dir === i.dir);
  const id = same.length && (i.versionId && same.every((p) => p.versionId !== i.versionId) ? i.versionId : i.profileId);
  const paths = others.filter((p) => p.dir !== i.dir).map((p) => p.dir.split(/[\\/]/).filter(Boolean));
  let depth = 1;
  while (depth < parts.length && paths.some((path) => path.slice(-depth).join('/') === parts.slice(-depth).join('/')))
    depth++;
  return [paths.length && parts.slice(-depth).join('/'), id].filter(Boolean).join(' · ');
}

function metadata([text, icon], icons) {
  if (!icon) return el('span', {}, text);
  const fallback = `${ICONS}#${icon}`;
  const image = el('img', { src: fallback, alt: '', draggable: false });
  image.onerror = () => {
    if (image.src.startsWith('data:')) image.src = fallback;
    else image.remove();
  };
  if (icon === 'folder') {
    icons?.then((found) => {
      const png = found?.[text];
      if (!image.isConnected || typeof png !== 'string') return;
      image.src = `data:image/png;base64,${png}`;
    });
  }
  return el('span', {}, image, text);
}

function launcherLabel(i) {
  return i.inferredLauncher ? t('Game folder') : i.launcher;
}

function row(i, peers, previous, icons) {
  const title = [i.name, distinction(i, peers)].filter(Boolean).join(' — ');
  const launcher = launcherLabel(i);
  const meta = [
    [i.mc && `Minecraft ${i.mc}`],
    [i.loader, i.loader === 'Fabric' ? 'fabric' : 'loader'],
    [launcher, launcher === t('Running game') ? 'running' : 'folder'],
  ].filter(([text]) => text);
  const identity = [title, ...meta.map(([text]) => text)].join(', ');
  const heading = el('summary', {}, el('span', { className: 'name' }, title));
  if (i.installed)
    heading.append(
      el('span', { className: 'installed' }, t('Litescape {version} installed', { version: i.installed })),
    );
  heading.append(el('span', { className: 'meta' }, ...meta.map((part) => metadata(part, icons))));
  const details = el('details', { open: previous?.querySelector('details').open ?? false }, heading);
  if (i.dir) details.append(note(i.dir));
  if (i.versionId) details.append(note(i.versionId));
  if (!i.blocker && i.mod) details.append(note(t('Compatible')));

  const shared = i.shared ? t('These profiles share a mods folder. Changes affect all of them.') : '';
  const warnings = shared ? [shared] : [];
  const actions = [];
  function action(channel, label) {
    const onclick = () => {
      const prompt = [];
      if (channel === 'uninstall') prompt.push(t('Remove all copies of Litescape from {name}?', { name: title }));
      if (shared) prompt.push(shared);
      if (prompt.length && !window.confirm([...prompt, i.dir].join('\n\n'))) return;
      return act(channel, i.key);
    };
    actions.push(
      el(
        'button',
        {
          type: 'button',
          className: channel,
          ariaLabel: `${label}, ${identity}`,
          ariaDescription: channel === 'install' ? warnings.join(' ') : shared,
          onclick,
        },
        label,
      ),
    );
  }
  if (i.blocker) {
    warnings.push(i.blocker);
  } else {
    const missing = new Intl.ListFormat(lang).format(i.missing.map((d) => NAMES[d]));
    if (i.mod && (!i.installed || i.update || (i.installed === i.mod.version && missing))) {
      const label = !i.installed
        ? t('Install')
        : i.installed !== i.mod.version
          ? t('Update to {version}', { version: i.mod.version })
          : t('Add missing mods');
      if (missing) {
        const vars = { mods: missing, action: label, n: i.missing.length };
        warnings.push(t('Missing {mods}. “{action}” downloads them from Modrinth.', vars));
      }
      action('install', label);
    } else if (missing) {
      warnings.push(t('Add {mods} manually from Modrinth.', { mods: missing }));
    }
  }
  if (i.installed && !i.unsafe && !(i.shared && i.blocker)) action('uninstall', t('Remove'));
  const item = el('li', {}, details);
  if (actions.length) item.append(el('div', { className: 'actions' }, ...actions));
  item.append(...warnings.map((text) => note(text, true)));
  return item;
}

function profile(i) {
  return JSON.stringify([i.dir, i.profileId, i.versionId, i.launcher, i.name, i.mc, i.loader]);
}

let last;
function render({ mod, instances, searched }, focused) {
  const notice = document.getElementById('searched');
  const previous = new Set((last ?? []).map((i) => i.key));
  if (instances.some((i) => !previous.has(i.key))) notice.textContent = '';
  else if (searched) notice.textContent = t('No new instances found in this library.');
  const rows = new Map((last ?? []).map((i, index) => [profile(i), list.children[index]]));
  if (!instances.length && (!last || last.length)) document.getElementById('setup').open = true;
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
  const group = (i) => JSON.stringify([i.name, launcherLabel(i), i.mc, i.loader]);
  const groups = Map.groupBy(instances, group);
  const active = document.activeElement;
  const target = active === document.body ? focused : active;
  const icons = window.litescapeHome?.launcherIcons?.().catch(() => null);
  let restore;
  const items = instances.map((i) => {
    const old = rows.get(profile(i));
    const item = row(i, groups.get(group(i)), old, i.inferredLauncher ? null : icons);
    if (old?.contains(target)) {
      const selector = target.tagName === 'BUTTON' ? `.${target.className}` : 'summary';
      restore = item.querySelector(selector) ?? item.querySelector('summary');
    }
    return item;
  });
  list.replaceChildren(...items);
  restore?.focus({ preventScroll: true });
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
  const focused = document.activeElement;
  for (const b of document.querySelectorAll('#installer button')) b.disabled = true;
  const before = summary.textContent;
  if (action === 'searchLibrary' || action === 'addFolder') summary.textContent = t('Looking for Minecraft instances…');
  else if (action !== 'instances') summary.textContent = t('Working… Downloads can take a minute.');
  try {
    render(await window.litescape[action](arg), focused);
    loadSchematics();
    if (error.textContent === t('The instance changed. Check the list and try again.')) error.textContent = '';
  } catch (e) {
    summary.textContent = before;
    const { message, formatted } = formatError(e);
    if (message === t('The instance changed. Check the list and try again.')) {
      try {
        render(await window.litescape.instances(), focused);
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
    if (focused?.isConnected && document.activeElement === document.body) focused.focus({ preventScroll: true });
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
