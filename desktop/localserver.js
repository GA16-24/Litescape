// A Fabric server on this computer with Litescape and Fabric API, for testing builds and farms.

import { execFile, spawn } from 'node:child_process';
import { EventEmitter } from 'node:events';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { t } from './i18n.js';
import { get, install, installDeps, jars, mcBase, readSmallJar } from './instances.js';

const JAVA = process.platform === 'win32' ? 'java.exe' : 'java';
/** The system property that turns on the mod's farm test (Farm.java), which overwrites the world where a test goes. */
const FARM_SERVER = 'litweb.farmServer';
/** The system property that tells the server this app's process ID, so it saves and stops if the app dies without quitting (Farm.java). */
const APP_PID = 'litweb.appPid';

/** Folders where launchers keep the Java they download for Minecraft, from defaultRoots(), and where Java managers install it. */
export function javaDirs(
  roots,
  env = process.env,
  home = os.homedir(),
  brewPrefixes = ['/opt/homebrew', '/usr/local', '/home/linuxbrew/.linuxbrew'],
) {
  // why: an app opened from the Dock, Finder or a desktop launcher doesn't get the PATH or JAVA_HOME that shell rc files set,
  // and Homebrew's openjdk is keg-only, so Java from Homebrew, SDKMAN, asdf or mise is only found in the folders they install to.
  const brew = brewPrefixes.flatMap((prefix) => {
    try {
      // Only the openjdk kegs: the scan follows symlinks, and opt/ links to every installed formula
      return fs
        .readdirSync(path.join(prefix, 'opt'))
        .flatMap((n) => (n.startsWith('openjdk') ? path.join(prefix, 'opt', n) : []));
    } catch {
      return [];
    }
  });
  return [
    env.JAVA_HOME,
    process.platform === 'darwin' && path.join(home, 'Library', 'Java', 'JavaVirtualMachines'),
    ...brew,
    path.join(home, '.sdkman', 'candidates', 'java'),
    path.join(home, '.asdf', 'installs', 'java'),
    path.join(env.XDG_DATA_HOME ?? path.join(home, '.local', 'share'), 'mise', 'installs', 'java'),
    ...roots.vanilla.map((r) => path.join(r, 'runtime')),
    // The Microsoft Store launcher keeps its runtimes here instead
    env.LOCALAPPDATA &&
      path.join(
        env.LOCALAPPDATA,
        'Packages',
        'Microsoft.4297127D64EC6_8wekyb3d8bbwe',
        'LocalCache',
        'Local',
        'runtime',
      ),
    ...roots.prism.map((r) => path.join(r, 'java')),
    ...roots.modrinth.map((r) => path.join(r, 'meta', 'java_versions')),
    ...roots.curseforge.map((r) => path.join(r, '..', 'Install', 'runtime')),
  ].filter(Boolean);
}

function javaVersion(bin) {
  return new Promise((resolve) => {
    execFile(bin, ['-version'], { timeout: 10000, windowsHide: true }, (err, stdout, stderr) => {
      const m = /version "(?:1\.)?(\d+)/.exec(`${stderr}${stdout}`);
      resolve(err || !m ? null : Number(m[1]));
    });
  });
}

/** The newest Java at least `need` among the given folders and the PATH, as { bin, major }, or null. */
export async function findJava(dirs, need) {
  const bins = new Set(['java']);
  for (const dir of dirs) {
    let files = [];
    try {
      files = fs.readdirSync(dir, { recursive: true });
    } catch {}
    for (const f of files)
      if (path.basename(f) === JAVA && path.basename(path.dirname(f)) === 'bin') bins.add(path.join(dir, f));
  }
  let best = null;
  for (const bin of bins) {
    const major = await javaVersion(bin);
    if (major >= need && major > (best?.major ?? 0)) best = { bin, major };
  }
  return best;
}

function hasLauncherMain(data) {
  if (data.readUInt32BE(0) !== 0xcafebabe) return false;
  let pos = 8;
  const nextShort = () => {
    const value = data.readUInt16BE(pos);
    pos += 2;
    return value;
  };
  const constantWidths = [0, 0, 0, 4, 4, 8, 8, 2, 2, 4, 4, 4, 4, 0, 0, 3, 2, 4, 4, 2, 2];
  const pool = [];
  const count = nextShort();
  for (let index = 1; index < count; index++) {
    const tag = data[pos++];
    if (tag === 1) {
      const length = nextShort();
      pool[index] = data.toString('utf8', pos, pos + length);
      pos += length;
    } else {
      if (!constantWidths[tag]) return false;
      if (tag === 7) pool[index] = data.readUInt16BE(pos);
      if (tag === 5 || tag === 6) index++;
      pos += constantWidths[tag];
    }
  }
  pos += 2;
  if (pool[pool[nextShort()]] !== 'net/fabricmc/installer/ServerLauncher') return false;
  pos += 2;
  const interfaces = nextShort();
  pos += interfaces * 2;
  const attributes = () => {
    let code = false;
    for (let left = nextShort(); left > 0; left--) {
      const name = pool[nextShort()];
      const length = data.readUInt32BE(pos);
      if (name === 'Code' && length > 12) code = true;
      pos += 4 + length;
    }
    return code;
  };
  let found = false;
  for (const kind of ['field', 'method']) {
    for (let left = nextShort(); left > 0; left--) {
      const flags = nextShort();
      const name = pool[nextShort()];
      const type = pool[nextShort()];
      const code = attributes();
      if (kind === 'method' && (flags & 9) === 9 && name === 'main' && type === '([Ljava/lang/String;)V' && code)
        found = true;
    }
  }
  attributes();
  return found && pos === data.length;
}

function launcherManifest(data) {
  const manifest = data.toString('latin1');
  if (!/[\r\n]$/.test(manifest)) return false;
  let named = false;
  let key = null;
  let mainClass = null;
  for (const line of manifest.split(/\r\n?|\n/)) {
    if (line.length > 510) return false;
    if (!line) {
      named = true;
      key = null;
      continue;
    }
    if (line.startsWith(' ')) {
      if (!key) return false;
      if (!named && key === 'main-class') mainClass += line.slice(1);
      continue;
    }
    const header = /^([\w-]{1,70}): (.*)$/.exec(line);
    if (!header || (named && !key && header[1].toLowerCase() !== 'name')) return false;
    key = header[1].toLowerCase();
    if (!named && key === 'main-class') {
      if (mainClass !== null) return false;
      mainClass = header[2];
    }
  }
  return mainClass === 'net.fabricmc.installer.ServerLauncher';
}

function validLauncher(file, mc) {
  try {
    if (!fs.statSync(file).isFile()) return false;
    const entries = readSmallJar(file);
    if (!entries || !launcherManifest(entries.get('META-INF/MANIFEST.MF'))) return false;
    const properties = new Map();
    const config = entries.get('install.properties').toString();
    for (const line of config.split(/\r\n?|\n/)) {
      if (!line || /^[#!]/.test(line)) continue;
      const match = /^([\w.-]+)=([^\\]*)$/.exec(line);
      if (!match || properties.has(match[1])) return false;
      properties.set(match[1], match[2]);
    }
    const main = entries.get('net/fabricmc/installer/ServerLauncher.class');
    return (
      properties.get('game-version') === mc &&
      /^[\w.+-]+$/.test(properties.get('fabric-loader-version') ?? '') &&
      hasLauncherMain(main)
    );
  } catch {
    return false;
  }
}

async function downloadLauncher(mc) {
  const stable = (list) => (list.find((v) => v.stable) ?? list[0])?.version;
  const loader = stable((await get(`https://meta.fabricmc.net/v2/versions/loader/${mc}`)).map((l) => l.loader));
  const installer = stable(await get('https://meta.fabricmc.net/v2/versions/installer'));
  if (!loader) throw new Error(t("Fabric doesn't support Minecraft {mc} yet", { mc }));
  if (![loader, installer].every((v) => /^[\w.+-]+$/.test(v))) throw new Error('Fabric meta sent an odd version');
  const url = `https://meta.fabricmc.net/v2/versions/loader/${mc}/${loader}/${installer}/server/jar`;
  return Buffer.from(await get(url, 'arrayBuffer'));
}

/** Puts the Fabric server launcher, Fabric API and the bundled mod in `dir`. The launcher fetches Minecraft itself. */
export async function setupServer(dir, mod) {
  const mc = mcBase(mod.mc);
  const jar = path.join(dir, `fabric-server-${mc}.jar`);
  fs.mkdirSync(dir, { recursive: true });
  const stage = fs.mkdtempSync(path.join(dir, '.fabric-'));
  const moves = [];
  const move = (from, to) => {
    fs.renameSync(from, to);
    moves.push({ from, to });
  };
  const backup = (file) => move(file, path.join(stage, `old-${path.basename(file)}`));
  try {
    const next = path.join(stage, 'launcher.jar');
    const cached = validLauncher(jar, mc);
    const old = [];
    if (!cached) {
      fs.writeFileSync(next, await downloadLauncher(mc));
      if (!validLauncher(next, mc))
        throw new Error(t('Invalid Fabric server launcher. Check your connection and try again'));
      for (const file of fs.readdirSync(dir, { withFileTypes: true })) {
        if (!file.isFile() || file.name === path.basename(jar)) continue;
        if (/^fabric-server-\d+\.\d+(?:\.\d+)?\.jar$/.test(file.name)) old.push(file.name);
      }
    }
    const api = jars(dir).filter(({ ids }) => ids.includes('fabric-api'));
    if (old.length || !fs.existsSync(jar) || !api.length) {
      await installDeps(stage, mc, ['fabric-api']);
      const replacement = jars(stage).find(({ ids }) => ids.includes('fabric-api'));
      if (!replacement) throw new Error('Invalid Fabric API jar from Modrinth');
      fs.mkdirSync(path.join(dir, 'mods'), { recursive: true });
      const target = path.join(dir, 'mods', path.basename(replacement.file));
      if (fs.existsSync(target) && !api.some(({ file }) => file === target))
        throw new Error(`Another mod already uses ${path.basename(target)}`);
      for (const { file } of api) backup(file);
      move(replacement.file, target);
    }
    prepareProperties(dir);
    for (const name of old) move(path.join(dir, name), path.join(stage, name));
    if (!cached) move(next, jar);
    install(dir, mod, backup);
  } catch (error) {
    for (const { from, to } of moves.reverse()) fs.renameSync(to, from);
    fs.rmSync(stage, { recursive: true });
    throw error;
  }
  fs.rmSync(stage, { recursive: true });
  return jar;
}

function prepareProperties(dir) {
  const props = path.join(dir, 'server.properties');
  // A new world is empty, so a farm test counts only what the farm itself makes. Spawn protection off, since nobody is op.
  // 'wx' writes only a new server's file, so the user's edits stay.
  try {
    fs.writeFileSync(
      props,
      'motd=Litescape test server\nspawn-protection=0\ngenerate-structures=false\nlevel-type=minecraft\\:flat\n' +
        'generator-settings={"layers"\\:[{"block"\\:"minecraft\\:air","height"\\:1}],"biome"\\:"minecraft\\:plains"}\n',
      { flag: 'wx' },
    );
  } catch (e) {
    if (e.code !== 'EEXIST') throw e;
  }
  // Kept even if edited: only this computer can join, and an empty server keeps ticking so farm tests run.
  setProps(props, { 'server-ip': '127.0.0.1', 'pause-when-empty-seconds': '0' });
}

function setProps(file, values) {
  let text = fs.readFileSync(file, 'utf8');
  for (const [k, v] of Object.entries(values)) {
    const line = `${k}=${v}`;
    const re = new RegExp(`^${k}=.*$`, 'm');
    text = re.test(text) ? text.replace(re, line) : `${text.replace(/\n?$/, '\n')}${line}\n`;
  }
  fs.writeFileSync(file, text);
}

export function eulaAccepted(dir) {
  try {
    return /^eula=true$/m.test(fs.readFileSync(path.join(dir, 'eula.txt'), 'utf8'));
  } catch {
    return false;
  }
}

export function acceptEula(dir) {
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, 'eula.txt'), `# Accepted in Litescape on ${new Date().toISOString()}\neula=true\n`);
}

/**
 * One server process. `onChange` gets { state } on each change, { line } per log line, and { farm } or { load } from
 * the mod's LITWEB-FARM and LITWEB-LOAD lines, also emitted as 'farm' and 'load'. Emits 'crashed' if it ends on its own.
 */
export class LocalServer extends EventEmitter {
  state = 'stopped'; // stopped, installing, starting, running, stopping
  log = [];
  farm = null;
  load = null;
  starts = 0; // processes started, so a farm test can tell its server from a later one
  #proc = null;
  #onChange;

  get running() {
    return this.#proc !== null;
  }

  constructor(onChange) {
    super();
    this.#onChange = onChange;
  }

  #set(state) {
    this.state = state;
    this.#onChange({ state });
  }

  #line(line) {
    const report = /\bLITWEB-(FARM|LOAD) (\{.*\})$/.exec(line);
    let value = null;
    try {
      value = report && JSON.parse(report[2]);
    } catch {} // a chat message that looks like a report
    if (value) {
      const key = report[1].toLowerCase();
      this[key] = value;
      this.#onChange({ [key]: this[key] });
      this.emit(key, this[key]);
      return;
    }
    this.log.push(line);
    if (this.log.length > 1000) this.log.shift();
    this.#onChange({ line });
    if (this.state === 'starting' && /\bDone \([\d.,]+s\)!/.test(line)) this.#set('running');
  }

  async start(dir, mod, java) {
    if (this.state !== 'stopped') return;
    this.#set('installing');
    let jar;
    try {
      jar = await setupServer(dir, mod);
    } catch (e) {
      this.#set('stopped');
      throw e;
    }
    this.#set('starting');
    const args = [
      '-Xmx2G',
      `-D${FARM_SERVER}=true`,
      `-D${APP_PID}=${process.pid}`,
      '-jar',
      path.basename(jar),
      'nogui',
    ];
    const proc = spawn(java, args, { cwd: dir, windowsHide: true }); // or Windows opens a console
    this.#proc = proc;
    this.starts++;
    for (const stream of [proc.stdout, proc.stderr]) {
      let rest = '';
      stream.setEncoding('utf8');
      stream.on('data', (chunk) => {
        const lines = (rest + chunk).split(/\r?\n/);
        rest = lines.pop();
        for (const l of lines) this.#line(l);
      });
    }
    proc.stdin.on('error', () => {}); // a command sent as the server goes down; 'close' follows
    proc.on('error', (e) => this.#line(`Couldn't start Java: ${e.message}`));
    proc.on('close', (code) => {
      this.#line(`Server stopped (exit code ${code}).`);
      const crashed = this.state !== 'stopping';
      this.#proc = null;
      this.#set('stopped');
      if (crashed) this.emit('crashed');
    });
  }

  /** Resolves once the server is up, or rejects if it stops first. */
  whenRunning() {
    return new Promise((resolve, reject) => {
      const check = () => {
        if (this.state === 'running') return resolve();
        if (this.state === 'stopped')
          return reject(new Error(t('The test server stopped. Its log is in the Test Server window')));
        setTimeout(check, 250);
      };
      check();
    });
  }

  send(command) {
    if (!this.#proc) return;
    const cmd = String(command)
      .replace(/[\r\n]/g, ' ')
      .replace(/^\//, '')
      .trim();
    if (!cmd) return;
    this.#line(`> ${cmd}`);
    if (/^stop\b/.test(cmd)) this.#set('stopping');
    this.#proc.stdin.write(`${cmd}\n`);
  }

  /** Saves the world and stops, killing the process if it hangs. Resolves once it has exited. */
  stop(timeout = 60000) {
    const proc = this.#proc;
    if (!proc) return Promise.resolve();
    const exited = new Promise((resolve) => proc.once('close', resolve));
    if (this.state !== 'stopping') this.send('stop');
    const timer = setTimeout(() => proc.kill(), timeout);
    return exited.finally(() => clearTimeout(timer));
  }
}
