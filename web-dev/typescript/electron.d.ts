// Only the BrowserWindow API used by chrome.ts. The checker runs without installing the desktop app.
declare module 'electron' {
  export class BrowserWindow {
    constructor(options: {
      width: number;
      height: number;
      title: string;
      x?: number;
      y?: number;
      parent?: BrowserWindow;
      webPreferences: { preload: string } | { partition: string };
      backgroundColor?: string;
      autoHideMenuBar?: boolean;
      minimizable?: boolean;
      fullscreenable?: boolean;
      titleBarStyle?: 'hiddenInset';
      trafficLightPosition?: { x: number; y: number };
    });
    webContents: {
      on(event: 'dom-ready', callback: () => void): void;
      insertCSS(css: string): Promise<string>;
    };
  }
}
