import { BrowserWindow } from 'electron';

declare const process: { readonly platform: string };

// macOS: the traffic lights sit in the viewer's top row, so that row drags the window. Selectors beat style.css on
// specificity, since Electron puts this sheet first. Zooming out doesn't scale the traffic lights, so the row and inset
// never drop below their 100% size (--zoom from drop.cjs). The sidebar grows by what the inset gains (style.css's
// 264px and 288px minus 84px), so the brand still fits.
const MAC_CHROME = `
  :root { --mac-inset: max(84px, 84px / var(--zoom, 1)); --mac-bar: max(52px, 52px / var(--zoom, 1)); }
  .app .brand, .app .topbar { -webkit-app-region: drag; height: var(--mac-bar); box-sizing: border-box; }
  .sidebar .brand { padding: 0 14px 0 var(--mac-inset); }
  .app.no-sidebar .topbar { padding-left: var(--mac-inset); }
  .app:not(.no-sidebar) { grid-template-columns: calc(180px + var(--mac-inset)) minmax(0, 1fr); }
  .sidebar .server-menu { max-height: min(420px, calc(100vh - var(--mac-bar) - 58px)); }
  @media (width > 900px) { .app .inspector { top: calc(var(--mac-bar) + 12px); max-height: calc(100% - var(--mac-bar) - 24px); } }
  @media (max-width: 900px) { .app .sidebar { width: calc(204px + var(--mac-inset)); } }
  body > main:has(> .head:first-child) { padding-top: 0; height: 100vh; overflow: auto; }
  main > .head:first-child {
    position: sticky; top: 0; z-index: 1; background: var(--bg); -webkit-app-region: drag;
    margin-inline: -20px; padding: 0 20px 0 var(--mac-inset); min-height: var(--mac-bar); flex-wrap: wrap;
  }
  button, input, select, a, dialog, [role=button], [tabindex] { -webkit-app-region: no-drag; }
`;

export function appWindow(options: ConstructorParameters<typeof BrowserWindow>[0]) {
  if (process.platform !== 'darwin') return new BrowserWindow(options);
  const win = new BrowserWindow({
    ...options,
    titleBarStyle: 'hiddenInset',
    trafficLightPosition: { x: 18, y: 20 },
  });
  win.webContents.on('dom-ready', () => win.webContents.insertCSS(MAC_CHROME));
  return win;
}
