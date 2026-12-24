import { t } from './i18n.js';

export const confirmedPackage = (phase) => ['ready', 'busy', 'approval'].includes(phase);

export function updateStatus({ phase, current, version, restart }) {
  const heading = {
    checking: t('Checking for updates…'),
    current: t("You're up to date"),
    available: t('Download'),
    downloading: t('Downloading…'),
    verifying: t('Verifying…'),
    checkFailed: t("Couldn't check for updates"),
    downloadFailed: t('Download failed. Check your connection and free space.'),
    verificationFailed: t('Could not verify this update. Nothing was installed.'),
    ready: t('Update verified'),
    busy: t('Close viewer and farm windows, stop the test server and wait for mod changes to finish.'),
    preparing: t('Preparing installation…'),
    installing: t('Installing…'),
    approval: t('macOS did not open the update. Review Privacy & Security, then try again. Your app is unchanged.'),
    macFailed: t('Could not install. Check folder permissions and macOS Privacy & Security.'),
    installFailed: t('Could not start the installer. Check your permissions.'),
    unsupported: t('Use your package manager or a writable installation of Litescape.'),
    brew: 'brew upgrade --cask GA16-24/tap/litescape',
  }[phase];
  const install = restart ? t('Install and restart') : t('Open installer');
  const versions = version
    ? t('Litescape {version} is out. You have {current}.', { version, current })
    : `Litescape ${current}`;
  return { heading, versions, install };
}
