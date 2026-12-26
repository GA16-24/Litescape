type Zoom = 'zoomIn' | 'zoomOut';
type Role = 'viewMenu' | 'reload' | 'forceReload' | 'toggleDevTools' | 'resetZoom' | Zoom | 'togglefullscreen';
type Item = { role: Role; label?: string };
type Accelerator = 'CommandOrControl+=' | 'CommandOrControl+numadd' | 'CommandOrControl+numsub';
type Shortcut = { role: Zoom; accelerator: Accelerator; visible: false };

// Electron's Zoom In answers only CmdOrCtrl+Plus, which Windows and Linux match as Ctrl+Shift+= alone.
// There the View menu gets hidden items for Ctrl+= and the numpad keys; hidden items keep their
// accelerators on Windows and Linux (menu-item.md, acceleratorWorksWhenHidden).
// role(name, label) makes each item; main.js passes one that translates the label.
export function viewMenu(
  platform: string,
  role: (name: Role, label: string) => Item = (name) => ({ role: name }),
): Item & { submenu: (Item | Shortcut | { type: 'separator' })[] } {
  const hidden = (name: Zoom, accelerator: Accelerator): Shortcut => ({ role: name, accelerator, visible: false });
  return {
    ...role('viewMenu', 'View'),
    // Electron's default viewMenu submenu (DefaultSubmenu in electron_api_menu_roles.cc), plus the hidden items.
    submenu: [
      role('reload', 'Reload'),
      role('forceReload', 'Force Reload'),
      role('toggleDevTools', 'Toggle Developer Tools'),
      { type: 'separator' },
      role('resetZoom', 'Actual Size'),
      role('zoomIn', 'Zoom In'),
      role('zoomOut', 'Zoom Out'),
      { type: 'separator' },
      role('togglefullscreen', 'Toggle Full Screen'),
      ...(platform === 'darwin'
        ? []
        : [
            hidden('zoomIn', 'CommandOrControl+='),
            hidden('zoomIn', 'CommandOrControl+numadd'),
            hidden('zoomOut', 'CommandOrControl+numsub'),
          ]),
    ],
  };
}
