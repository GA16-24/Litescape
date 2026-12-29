// A disposable profile still shares the user's system protocol preferences.
export function launchPackaged(electron, executablePath, home, files) {
  // CI's Ubuntu doesn't let an unpacked app set up Chromium's sandbox, and has no GPU: WebGL is software there.
  const linux = process.platform === 'linux' ? ['--no-sandbox', '--enable-unsafe-swiftshader'] : [];
  return electron.launch({
    executablePath,
    args: [`--user-data-dir=${home}`, '--litescape-no-protocol-registration', ...linux, ...files],
    env: { ...process.env, HOME: home, USERPROFILE: home, APPDATA: home, XDG_DATA_HOME: home },
    timeout: 60_000,
  });
}
