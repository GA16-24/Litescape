type Desktop = 'win' | 'mac' | 'linux';
type DeviceInput = {
  userAgent: string;
  maxTouchPoints: number;
  userAgentData?: { mobile: boolean };
};
type CpuHints = { architecture?: string; bitness?: string };
type ArchitectureInput = {
  userAgent: string;
  userAgentData?: {
    getHighEntropyValues(hints: (keyof CpuHints)[]): Promise<CpuHints>;
  };
};

export function device({ userAgent, maxTouchPoints, userAgentData }: DeviceInput): Desktop | 'mobile' | null {
  if (
    userAgentData?.mobile ||
    /Android|iPhone|iPod|iPad|Windows Phone|Mobile/i.test(userAgent) ||
    (/Macintosh/.test(userAgent) && maxTouchPoints > 1)
  )
    return 'mobile';
  if (/Macintosh/.test(userAgent)) return 'mac';
  if (/Windows NT/.test(userAgent)) return 'win';
  if (/Linux/.test(userAgent) && !/CrOS/.test(userAgent)) return 'linux';
  return null;
}

export async function architecture({ userAgent, userAgentData }: ArchitectureInput): Promise<'arm64' | 'x64' | null> {
  try {
    const hints = await userAgentData?.getHighEntropyValues(['architecture', 'bitness']);
    if (hints?.bitness === '64' && hints.architecture === 'arm') return 'arm64';
    if (hints?.bitness === '64' && hints.architecture === 'x86') return 'x64';
    if (hints?.bitness === '32') return null;
  } catch {
    // Browsers may deny high-entropy hints.
  }
  if (/aarch64|arm64/i.test(userAgent)) return 'arm64';
  if (/Linux x86_64/i.test(userAgent)) return 'x64';
  return null;
}

export const packages: Record<Desktop, readonly string[]> = {
  win: ['win-x64.exe', 'win-arm64.exe'],
  mac: ['mac-universal.dmg'],
  linux: [
    'linux-x86_64.AppImage',
    'linux-arm64.AppImage',
    'linux-amd64.deb',
    'linux-arm64.deb',
    'linux-x86_64.rpm',
    'linux-aarch64.rpm',
  ],
};

export function asset(version: string, name: string): string {
  return `https://github.com/GA16-24/Litescape/releases/download/v${version}/${encodeURIComponent(name)}`;
}
