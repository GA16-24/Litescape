import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { pclLibraries, subdirs } from './discovery.js';

// Query only Java working directories or native library paths. Java arguments can contain login tokens.
export function localHints(platform = process.platform, execute = execFileSync, proc = '/proc') {
  const games = new Set();
  const pcl = [];
  const options = {
    timeout: 1500,
    maxBuffer: 65536,
    encoding: 'utf8',
    windowsHide: true,
    stdio: ['ignore', 'pipe', 'ignore'],
  };
  try {
    if (platform === 'linux') {
      for (const dir of subdirs(proc, 2048)) {
        if (!/^\d+$/.test(path.basename(dir))) continue;
        try {
          if (fs.readFileSync(path.join(dir, 'comm'), 'utf8').trim() === 'java')
            games.add(fs.readlinkSync(path.join(dir, 'cwd')));
        } catch {
          // The process exited or belongs to another user.
        }
        if (games.size >= 32) break;
      }
    } else if (platform === 'darwin') {
      const output = execute(
        '/usr/sbin/lsof',
        ['-nP', '-a', '-u', String(process.getuid()), '-c', '/^java$/', '-d', 'cwd', '-Fn0'],
        options,
      );
      for (const field of output.split('\0')) if (field.startsWith('n/')) games.add(field.slice(1));
    } else if (platform === 'win32') {
      const shell = path.win32.join(
        process.env.SystemRoot || 'C:\\Windows',
        'System32',
        'WindowsPowerShell',
        'v1.0',
        'powershell.exe',
      );
      const script = String.raw`
        [Console]::OutputEncoding = [Text.Encoding]::UTF8
        'PCL=' + [Microsoft.Win32.Registry]::GetValue('HKEY_CURRENT_USER\Software\PCL','LaunchFolders','')
        Get-Process -Name java,javaw -ErrorAction SilentlyContinue | Select-Object -First 32 | ForEach-Object {
          $_.Modules | Where-Object ModuleName -eq 'lwjgl.dll' | ForEach-Object { $_.FileName }
        }
        exit 0`;
      const output = execute(shell, ['-NoProfile', '-NonInteractive', '-Command', script], options);
      for (const line of output.split(/\r?\n/)) {
        if (line.startsWith('PCL=')) pcl.push(...pclLibraries(line.slice(4)));
        else if (path.win32.isAbsolute(line) && /\\[^\\]*natives[^\\]*\\lwjgl\.dll$/i.test(line))
          games.add(path.win32.dirname(path.win32.dirname(line)));
      }
    }
  } catch {
    // Optional OS facilities may be unavailable or restricted.
  }
  return { games: [...games].slice(0, 32), pcl };
}
