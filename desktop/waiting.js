// The instance list on the waiting page. window.litescape comes from preload.cjs.
import { lang, t, translateDom, use } from './i18n.js';

await use(await window.litescape.lang());
translateDom(document.documentElement);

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
  if (duplicate) info.append(note(i.dir));
  if (i.installed) info.append(note(t('Litescape {version} installed', { version: i.installed })));
  const actions = [];
  if (i.blocker) {
    info.append(note(i.blocker, true));
  } else {
    const missing = new Intl.ListFormat(lang).format(i.missing.map((d) => NAMES[d]));
    if (missing)
      info.append(
        note(t('Missing {mods}. Install downloads them from Modrinth.', { mods: missing, n: i.missing.length }), true),
      );
    if (i.mod && (!i.installed || i.update || (i.installed === i.mod.version && missing))) {
      const label = !i.installed
        ? t('Install')
        : i.installed !== i.mod.version
          ? t('Install {version}', { version: i.mod.version })
          : t('Add missing mods');
      actions.push(el('button', { type: 'button', onclick: () => act('install', i.key) }, label));
    }
  }
  if (i.installed && !i.unsafe)
    actions.push(el('button', { type: 'button', onclick: () => act('uninstall', i.key) }, t('Remove')));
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
  } catch (e) {
    summary.textContent = before;
    const message = e.message.replace(/^Error invoking remote method '[^']+': (Error: )?/, '');
    // Windows locks a loaded jar, so a file error usually means the game is still running.
    error.textContent = /^E[A-Z]+:/.test(message)
      ? t('{error}. If Minecraft is running in that instance, close it and try again.', { error: message })
      : /[.。]$/.test(message)
        ? message
        : t('{error}.', { error: message });
    error.scrollIntoView({ block: 'nearest' }); // it's below the list
  } finally {
    busy = false;
    for (const b of document.querySelectorAll('#installer button')) b.disabled = false;
  }
}

document.getElementById('open').onclick = () => window.litescape.openSchematic();
document.getElementById('create').onclick = () => act('createInstance');
document.getElementById('search').onclick = () => act('searchLibrary');
document.getElementById('add').onclick = () => act('addFolder');
document.getElementById('server').onclick = () => window.litescape.openServer();
document.getElementById('farm').onclick = () => window.litescape.openFarm();
// A newer app means a newer mod, so say so above everything. The link (DOWNLOAD in update.js) opens in the browser.
async function showUpdate() {
  const u = await window.litescape.update();
  if (!u) return;
  const box = document.getElementById('update');
  box.querySelector('p').textContent = t('Litescape {version} is out. You have {current}.', u);
  box.hidden = false;
}

window.addEventListener('focus', () => {
  act('instances');
  showUpdate();
});
act('instances');
showUpdate();
