// Electron's Zoom In answers only CmdOrCtrl+Plus, which Windows and Linux match as Ctrl+Shift+= alone.
// There the View menu gets hidden items for Ctrl+= and the numpad keys; hidden items keep their
// accelerators on Windows and Linux (menu-item.md, acceleratorWorksWhenHidden). macOS keeps the stock menu.
export function viewMenu(platform) {
  if (platform === 'darwin') return { role: 'viewMenu' };
  const hidden = (role, accelerator) => ({ role, accelerator, visible: false });
  return {
    role: 'viewMenu',
    // Electron's default viewMenu submenu (DefaultSubmenu in electron_api_menu_roles.cc), plus the hidden items.
    submenu: [
      { role: 'reload' },
      { role: 'forceReload' },
      { role: 'toggleDevTools' },
      { type: 'separator' },
      { role: 'resetZoom' },
      { role: 'zoomIn' },
      { role: 'zoomOut' },
      { type: 'separator' },
      { role: 'togglefullscreen' },
      hidden('zoomIn', 'CommandOrControl+='),
      hidden('zoomIn', 'CommandOrControl+numadd'),
      hidden('zoomOut', 'CommandOrControl+numsub'),
    ],
  };
}
