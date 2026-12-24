import assert from 'node:assert/strict';
import { test } from 'node:test';

test('updater buttons say what they do in every language', async (ctx) => {
  const controls = {
    en: ['Cancel', 'Install and restart', 'Open installer'],
    de: ['Abbrechen', 'Installieren und neu starten', 'Installationsprogramm öffnen'],
    es: ['Cancelar', 'Instalar y reiniciar', 'Abrir instalador'],
    fr: ['Annuler', 'Installer et redémarrer', 'Ouvrir le programme d’installation'],
    ja: ['キャンセル', 'インストールして再起動', 'インストーラを開く'],
    ko: ['취소', '설치 후 다시 시작', '설치 프로그램 열기'],
    'pt-BR': ['Cancelar', 'Instalar e reiniciar', 'Abrir instalador'],
    ru: ['Отмена', 'Установить и перезапустить', 'Открыть установщик'],
    'zh-CN': ['取消', '安装并重启应用', '打开安装程序'],
    'zh-TW': ['取消', '安裝並重新啟動 App', '開啟安裝程式'],
  };
  ctx.after(() => {
    delete globalThis.window;
    delete globalThis.document;
  });
  for (const [code, [cancel, restart, installer]] of Object.entries(controls)) {
    const action = {},
      later = {},
      heading = {};
    const dom = { '#action': action, '#later': later, h1: heading };
    globalThis.document = { documentElement: {}, querySelector: (key) => dom[key] ?? { setAttribute() {} } };
    let render;
    globalThis.window = {
      litescape: {
        lang: () => code,
        onUpdate: (fn) => {
          render = fn;
        },
        update: (op) => op ?? { phase: 'checking', current: '1.0.0' },
      },
    };
    await import(`./update-window.js?${code}`);
    const show = (phase, props) => render({ phase, current: '1.0.0', version: '1.0.1', ...props });
    for (const phase of ['verifying', 'preparing']) {
      show(phase, phase === 'preparing' ? {} : { percent: 25 });
      assert.deepEqual(
        [later.hidden, later.textContent, later.onclick(), action.hidden],
        [false, cancel, 'cancel', true],
      );
    }
    show('downloadFailed');
    const failure = heading.textContent;
    assert.equal(action.hidden, true);
    assert.equal(action.onclick, null);
    show('ready', { restart: true });
    assert.notEqual(failure, heading.textContent);
    assert.deepEqual([action.hidden, action.textContent, action.onclick()], [false, restart, 'install']);
    show('ready', { restart: false });
    assert.deepEqual([action.textContent, action.onclick()], [installer, 'install']);
    show('approval', { restart: true });
    assert.ok(heading.textContent.includes('macOS'));
    assert.equal(action.textContent, restart);
  }
});
