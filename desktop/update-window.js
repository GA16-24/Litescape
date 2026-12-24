import { t, use } from './i18n.js';

const api = window.litescape;
document.documentElement.lang = await api.lang();
await use(document.documentElement.lang);
document.title = t('Update Litescape');
const progress = document.querySelector('progress');
const later = document.querySelector('#later');
const action = document.querySelector('#action');
const title = document.querySelector('h1');

function render(state) {
  const { phase, version, current, percent, restart } = state;
  const transfer = percent !== undefined;
  const busy = transfer || phase === 'checking';
  const installing = phase === 'installing' || phase === 'preparing';
  const ready = phase === 'ready' || phase === 'busy' || phase === 'approval';
  const retry = ['downloadFailed', 'verificationFailed', 'installFailed', 'macFailed', 'checkFailed'].includes(phase);
  const headings = {
    checking: t('Checking for updates…'),
    current: t("You're up to date"),
    available: t('Update Litescape'),
    downloading: t('Downloading…'),
    verifying: t('Verifying…'),
    checkFailed: t("Couldn't check for updates"),
    downloadFailed: t('Download failed. Check your connection and free space.'),
    verificationFailed: t('Could not verify this update. Nothing was installed.'),
    ready: t('Update verified'),
    busy: t('Close schematic and farm windows, stop the test server and wait for mod changes to finish.'),
    preparing: t('Preparing installation…'),
    installing: t('Installing…'),
    approval: t('macOS did not open the update. Review Privacy & Security, then try again. Your app is unchanged.'),
    macFailed: t('Could not install. Check folder permissions and macOS Privacy & Security.'),
    installFailed: t('Could not start the installer. Check your permissions.'),
    unsupported: t('Use your package manager or a writable installation of Litescape.'),
    brew: 'brew upgrade --cask GA16-24/tap/litescape',
  };
  if (title.textContent !== headings[phase]) title.textContent = headings[phase];
  document.querySelector('#version').textContent = version
    ? t('Litescape {version} is out. You have {current}.', state)
    : `Litescape ${current}`;
  document.querySelector('#detail').textContent = ready
    ? restart
      ? t('Save your work. Litescape will close and reopen.')
      : t('Save your work. Litescape will close. Finish in the system installer and reopen the app.')
    : transfer
      ? `${percent}%`
      : '';
  progress.hidden = !transfer;
  if (transfer) {
    progress.value = percent;
    progress.setAttribute('aria-label', title.textContent);
  }
  action.hidden = !(ready || retry || phase === 'available');
  action.textContent = ready
    ? restart
      ? t('Install and restart')
      : t('Open installer')
    : retry
      ? t('Try again')
      : t('Download');
  action.onclick = () => api.update(ready ? 'install' : phase === 'checkFailed' ? 'check' : 'download');
  later.hidden = installing;
  later.textContent = busy ? t('Cancel') : action.hidden ? t('Close') : t('Later');
  later.onclick = () => (busy ? api.update('cancel') : window.close());
}

api.onUpdate(render);
render(await api.update());
