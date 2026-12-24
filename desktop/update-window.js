import { t, use } from './i18n.js';
import { confirmedPackage, updateStatus } from './update-status.js';

const api = window.litescape;
document.documentElement.lang = await api.lang();
await use(document.documentElement.lang);
document.title = t('Update Litescape');
const later = document.querySelector('#later');
const action = document.querySelector('#action');

function render(state) {
  const { phase, percent, restart } = state;
  const { heading, versions, install } = updateStatus(state);
  const ready = confirmedPackage(phase);
  const busy = phase === 'verifying' || phase === 'preparing';
  const title = document.querySelector('h1');
  if (title.textContent !== heading) title.textContent = heading;
  document.querySelector('#version').textContent = versions;
  document.querySelector('#detail').textContent = ready
    ? restart
      ? t('Save your work. Litescape will close and reopen.')
      : t('Save your work. Litescape will close. Finish in the system installer and reopen the app.')
    : percent !== undefined
      ? `${percent}%`
      : '';
  action.hidden = !ready;
  action.textContent = install;
  action.onclick = ready ? () => api.update('install') : null;
  later.hidden = phase === 'installing';
  later.textContent = busy ? t('Cancel') : ready ? t('Later') : t('Close');
  later.onclick = () => (busy ? api.update('cancel') : window.close());
}
api.onUpdate(render);
render(await api.update());
