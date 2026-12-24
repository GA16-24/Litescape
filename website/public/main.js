import { device } from './platform.js';

const os = device(navigator);
const $ = (id) => document.getElementById(id);

const chinese = document.documentElement.lang === 'zh-CN';
const language = $('language');
function matchSection() {
  language.hash = location.hash;
}
matchSection();
window.addEventListener('hashchange', matchSection);

// Homebrew covers macOS and Linux. On a Mac it's also the way around the missing notarization.
if (os === 'mac' || os === 'linux') $('brew').hidden = false;
if (os === 'mac') $('mac-note').hidden = $('mac-step').hidden = false;

// With a mouse, a wide screen and WebGL 2, swap the screenshot for the live viewer. Everyone else keeps
// the screenshot, which links to the demo. The viewer only takes input after a click, so scrolling the
// page over it doesn't zoom the camera. Off screen the iframe is removed, not navigated, so it stops
// polling without adding history entries.
const stage = $('stage');
if (matchMedia('(min-width: 960px) and (hover: hover)').matches && window.WebGL2RenderingContext) {
  const href = $('stage-link').href;
  // The embed shares the viewer's saved state with /demo/. Reset what would hide the live build
  // (collapsed panels, another server, the Shaders tab, hidden blocks); theme and language stay.
  try {
    for (const k of ['sidebar', 'inspector', 'server', 'tab', 'hidden']) localStorage.removeItem(`litweb.${k}`);
  } catch {}
  stage.replaceChildren($('stage-link').querySelector('picture'));
  const grab = document.createElement('button');
  grab.className = 'grab';
  grab.type = 'button';
  grab.textContent = chinese ? '点击控制视角' : 'Click to take the camera';
  stage.append(grab);
  stage.closest('.demo').classList.add('has-live');
  let frame = null;
  const mount = () => {
    const f = document.createElement('iframe');
    frame = f;
    f.title = chinese ? 'Litescape 查看器实时演示' : 'Live demo of the Litescape viewer';
    f.inert = true;
    f.src = href;
    f.onload = () => setTimeout(() => frame === f && stage.classList.add('ready'), 600);
    stage.append(f);
  };
  const unmount = () => {
    frame?.remove();
    frame = null;
    stage.classList.remove('ready', 'active');
  };
  grab.onclick = () => {
    if (!frame) return;
    stage.classList.add('active');
    frame.inert = false;
    frame.focus();
  };
  stage.addEventListener('mouseleave', () => {
    stage.classList.remove('active');
    if (frame) frame.inert = true;
  });
  new IntersectionObserver(([e]) => (e.isIntersecting ? !frame && mount() : frame && unmount())).observe(stage);
}

for (const b of document.querySelectorAll('[data-copy]')) {
  const hint = b.querySelector('.copy-hint');
  b.addEventListener('click', async () => {
    try {
      await navigator.clipboard.writeText(b.dataset.copy);
      b.classList.add('done');
      hint.textContent = chinese ? '已复制' : 'Copied';
    } catch {
      hint.textContent = chinese ? '请选中后复制' : 'Select and copy';
    }
    setTimeout(() => {
      b.classList.remove('done');
      hint.textContent = chinese ? '复制' : 'Copy';
    }, 1600);
  });
}
