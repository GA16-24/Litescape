import { architecture, asset, device, packages } from './platform.js';

const $ = (id) => document.getElementById(id);
const zh = document.documentElement.lang === 'zh-CN';
const current = device(navigator);
const mobile = current === 'mobile';

function matchLanguage() {
  $('language').hash = location.hash;
}
matchLanguage();
window.addEventListener('hashchange', matchLanguage);

function copyButton(button, value) {
  const status = document.createElement('span');
  status.setAttribute('role', 'status');
  button.parentElement.after(status);
  button.onclick = async () => {
    const text = value();
    try {
      await navigator.clipboard.writeText(text);
      if (text === value()) status.textContent = zh ? '已复制' : 'Copied';
    } catch {
      if (text !== value()) return;
      const manual = document.createElement('input');
      manual.readOnly = true;
      manual.value = text;
      const message = zh ? '请手动复制' : 'Select and copy';
      manual.setAttribute('aria-label', message);
      status.replaceChildren(message, manual);
      manual.focus();
      manual.select();
    }
  };
  return () => status.replaceChildren();
}

$('command').hidden = false;
copyButton($('command'), () => document.querySelector('#brew code').textContent);
if (mobile && $('sample')) {
  $('sample').hidden = true;
  $('copy-guide').hidden = false;
  copyButton($('copy-guide'), () => new URL('#oak-arch', location.origin + location.pathname).href);
}

function setup({ files, version, minecraft }, cpu) {
  if (
    !Object.keys(minecraft).length ||
    Object.values(packages)
      .flat()
      .some((suffix) => !files[`Litescape-${version}-${suffix}`])
  )
    throw new Error('Incomplete release');
  const select = $('package');
  const systems = document.querySelectorAll('[data-os]');
  const reset = copyButton($('share'), () => $('app').href);
  if (mobile) {
    $('intro').textContent = zh
      ? '选择电脑系统，复制链接后在电脑上打开。'
      : 'Choose a package and open the copied link on your computer.';
  }

  function choose(button) {
    const os = button.dataset.os;
    const platform = button.textContent.trim();
    const options = packages[os].map((suffix) => {
      const name = `Litescape-${version}-${suffix}`;
      const extension = suffix.split('.')[1];
      const format = extension === 'AppImage' ? extension : extension.toUpperCase();
      const arch = /arm64|aarch64/.test(suffix) ? 'ARM64' : 'x64';
      return new Option(os === 'mac' ? 'DMG' : `${format} · ${arch}`, name);
    });
    if (os === current && !cpu && os !== 'mac') {
      options.unshift(new Option(zh ? '选择安装包' : 'Choose a package', ''));
    }
    select.replaceChildren(...options);
    if (os === current && cpu === 'arm64') select.selectedIndex = 1;
    select.hidden = os === 'mac';
    $('mac').hidden = os !== 'mac';
    $('choice').hidden = false;
    for (const b of systems) b.setAttribute('aria-pressed', String(b === button));
    $('app').querySelector('span').textContent = zh ? `下载 ${platform} 版` : `Download for ${platform}`;
    $('share').textContent = zh ? `复制 ${platform} 链接` : `Copy ${platform} link`;

    select.onchange = () => {
      reset();
      $('app').hidden = mobile || !select.value;
      $('share').hidden = !mobile || !select.value;
      if (!select.value) {
        $('info').textContent = zh
          ? '请确认电脑使用 x64 还是 ARM64。'
          : 'Check whether your computer uses x64 or ARM64.';
        return;
      }
      const size = Math.round(files[select.value] / 1e6);
      const type = os === 'mac' ? 'DMG · Apple silicon / Intel' : platform;
      $('info').textContent = `Litescape ${version} · ${type} · ${size} MB`;
      $('app').href = asset(version, select.value);
    };
    select.onchange();
  }

  for (const button of systems) {
    button.onclick = () => {
      if (button.getAttribute('aria-pressed') !== 'true') choose(button);
      const primary = mobile ? $('share') : $('app');
      (select.hidden ? primary : select).focus();
    };
    if (button.dataset.os === current) choose(button);
  }
  const game = $('game');
  const clear = copyButton($('copy-jar'), () => $('mod').href);
  const versions = Object.keys(minecraft).sort((a, b) => b.localeCompare(a, 'en', { numeric: true }));
  for (const v of versions) game.add(new Option(v, v));
  game.onchange = () => {
    clear();
    $('mod').hidden = mobile || !game.value;
    $('copy-jar').hidden = !mobile || !game.value;
    if (game.value) $('mod').href = asset(version, minecraft[game.value]);
  };
  game.onchange();
  $('fallback').hidden = $('jar-fallback').hidden = true;
  $('installer').hidden = $('manual').hidden = false;
}

const release = fetch('/downloads.json').then((response) => {
  if (!response.ok) throw new Error('Release information unavailable');
  return response.json();
});
const cpu = current === 'win' || current === 'linux' ? architecture(navigator) : null;
Promise.all([release, cpu])
  .then(([data, arch]) => setup(data, arch))
  .catch(() => {
    // Leave the static release links available if the catalog fails to load.
  });
