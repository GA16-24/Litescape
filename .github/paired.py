"""Run two isolated production checks against the same strict build."""
import fcntl
import os
import signal
import subprocess
import sys
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
from threading import Lock

temp = Path(os.environ['RUNNER_TEMP'])
if sys.argv[1] == '--gradle':
    # Loom can refresh shared files after a failed setup, even before --refresh-dependencies.
    with (temp / 'loom.lock').open('a') as lock:
        first = os.environ.get('LITESCAPE_DOWNLOAD_ATTEMPT') == '1'
        fcntl.flock(lock, fcntl.LOCK_SH if first else fcntl.LOCK_EX)
        rc = subprocess.call(['./gradlew', *sys.argv[2:]])
        sys.exit(rc if rc >= 0 else 128 - rc)

line, primary, other = (os.environ[k] for k in ('LINE', 'MINECRAFT', 'ALSO'))
if (line, primary, other) not in {('1.21.6', '1.21.6', '1.21.8'), ('1.21.2', '1.21.2', '1.21.3'), ('26.1', '26.1', '26.1.2')}:
    sys.exit('Unexpected Minecraft pair')
release, = Path('build/libs').glob('*.jar')
expected = release.read_bytes()
output = Lock()


def production(project, version):
    build = project / 'versions' / line / 'build'
    root = build / 'production' / version
    if root.exists():
        raise FileExistsError(f'Stale Minecraft {version} output')
    cmd = ['.github/retry-downloads.sh', sys.executable, str(Path(__file__).resolve()), '--gradle',
           f':{line}:productionTest', f'-Ptest_minecraft={version}', '--configure-on-demand',
           '--init-script', '.github/ci.init.gradle', '--warning-mode=fail', '--stacktrace',
           '--build-cache', '--init-script', '.github/javac-only.gradle']
    with subprocess.Popen(cmd, cwd=project, env=dict(os.environ, MINECRAFT=version),
                          stdout=subprocess.PIPE, stderr=subprocess.STDOUT, text=True, errors='replace') as proc:
        for text in proc.stdout:
            with output:
                if text.startswith('::warning::A download failed '):
                    print(f'::warning::Minecraft {version} {text[11:].rstrip()}', flush=True)
                print(f'[{version}] {text.rstrip()}', flush=True)
        rc = proc.wait()
    if rc:
        return rc if rc > 0 else 128 - rc
    for marker in ('client/litweb-fixtures/passed', 'server/litweb-server-ok'):
        if not (root / marker).is_file():
            raise FileNotFoundError(f'Missing {marker}')
    if (build / 'libs' / release.name).read_bytes() != expected:
        raise OSError('Production JAR differs from the strict build')
    return 0


def run(project, version):
    try:
        rc = production(project, version)
    except OSError as error:
        with output:
            print(f'[{version}] {error}', flush=True)
        rc = 1
    with output:
        print(f'Minecraft {version} exited {rc}', flush=True)
        if rc:
            print(f'::error::Minecraft {version} failed', flush=True)
    return rc


def cancel(*_):
    signal.signal(signal.SIGTERM, signal.SIG_IGN)
    os.killpg(os.getpid(), signal.SIGTERM)
    sys.exit(130)


if os.getpgrp() != os.getpid():
    os.setpgrp()
for sig in (signal.SIGINT, signal.SIGTERM):
    signal.signal(sig, cancel)
with ThreadPoolExecutor(2) as workers:
    results = [workers.submit(run, Path('.'), primary), workers.submit(run, Path(sys.argv[1]), other)]
sys.exit(int(any(result.result() for result in results)))
