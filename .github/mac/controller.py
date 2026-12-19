"""One launchd tick from a reviewed, installed copy. Only the VM checks out the merge."""
import fcntl
import json
import os
import re
import shutil
import subprocess
import tempfile
import time
from datetime import datetime
from pathlib import Path

from receipt import REPO, REPO_ID, Revision, api, owner

ROOT = Path(__file__).resolve().parent
LOCK = Path.home() / ".gradle/litescape-checks.lock"
URL = "https://github.com/" + REPO + ".git"
ENV = {"PATH": "/usr/bin:/bin", "GIT_CONFIG_NOSYSTEM": "1", "GIT_CONFIG_GLOBAL": "/dev/null",
       "GIT_TERMINAL_PROMPT": "0", "GITHUB_EVENT_NAME": "pull_request"}


def candidate(run):
    if not (run["event"] == "pull_request" and run["workflow_id"] == 430049665
            and run["status"] in {"queued", "in_progress"} and run["run_attempt"] == 1
            and owner(run["actor"]) and owner(run["triggering_actor"])
            and run["head_repository"]["id"] == REPO_ID and len(run["pull_requests"]) == 1):
        return None
    pr = run["pull_requests"][0]
    match = re.fullmatch(rf"PR {pr['number']} merge ([0-9a-f]{{40}})", run["display_title"])
    if (match and pr["base"]["ref"] == "main" and pr["head"]["ref"] == run["head_branch"]
            and pr["head"]["sha"] == run["head_sha"]):
        return Revision(pr["number"], run["id"], run["head_sha"], pr["base"]["sha"], match[1])


def source(directory, rev):
    def git(*args):
        return subprocess.check_output(["git", *args], cwd=directory, env=ENV, timeout=20).decode().strip()

    git("init", "--bare", "-q")
    git("fetch", "-q", "--no-tags", "--depth=2", URL, rev.merge)
    if git("rev-parse", "FETCH_HEAD", "FETCH_HEAD^1", "FETCH_HEAD^2").splitlines() != [rev.merge, rev.base, rev.head]:
        return False
    if git("diff", "--name-only", rev.base, rev.merge, "--", ".github/workflows", ".github/mac"):
        return False
    if git("rev-parse", rev.merge + ":web-dev/package-lock.json") != "84314d6177b4e3de754bdfc974bef2a68ee82436":
        return False
    if git("rev-parse", rev.merge + ":web-dev/package.json") != "f25fd27405433f0b75d6a77ba0a6b264396c0114":
        return False
    pins = git("rev-parse", *[rev.merge + ":" + path for path in (
        ".github/workflows/ci.yml", ".github/mac", ".github/docs-only.sh")])
    if pins != (ROOT / "pins").read_text().strip():
        return False
    git("update-ref", "HEAD", rev.merge)
    # This is the installed selector, never a file from the fetched tree.
    if subprocess.check_output([ROOT / "docs-only.sh"], cwd=directory, env=ENV, timeout=5).strip() != b"code=true":
        return False
    objects = git("rev-list", "--objects", "--no-object-names", "--no-walk", rev.merge)
    with (directory / "source.pack").open("wb") as output:
        subprocess.run(["git", "pack-objects", "--stdout"], cwd=directory, env=ENV,
                       input=(objects + "\n").encode(), stdout=output, timeout=10, check=True)
    (directory / "revision").write_text(rev.merge)
    return True


def guest(directory):
    disk = directory / "initrd"
    with disk.open("wb") as out, (ROOT / "ramdisk").open("rb") as base:
        shutil.copyfileobj(base, out)
        subprocess.run(["cpio", "-o", "-H", "newc", "-R", "0:0"], cwd=directory,
                       input=b"source.pack\nrevision\n", stdout=out, env=ENV, check=True, timeout=5)
    result = subprocess.check_output([ROOT / "boot", disk, "browsers.img"], cwd=ROOT, env=ENV, timeout=140)
    return {b"PASS": "success", b"FAIL": "failure"}.get(result.strip())


def current(rev, request):
    return (candidate(api(f"actions/runs/{rev.run}")) == rev and not any(rev.statuses())
            and request == rev.request())


def execute(rev):
    request = rev.request()
    if not request or any(rev.statuses()):
        return
    with tempfile.TemporaryDirectory() as tmp:
        directory = Path(tmp)
        if not source(directory, rev) or not current(rev, request):
            return
        result = guest(directory)
    if result and current(rev, request):
        api(f"statuses/{rev.head}", context=rev.context, state=result, description=request,
            target_url=f"https://github.com/{REPO}/actions/runs/{rev.run}")
        print(rev.context, result)


def tick():
    runs = api("actions/workflows/ci.yml/runs?event=pull_request&per_page=5")["workflow_runs"]
    for run in runs:
        if time.time() - datetime.fromisoformat(run["created_at"].replace("Z", "+00:00")).timestamp() > 25:
            continue
        rev = candidate(run)
        if rev:
            with LOCK.open("a") as lock:
                try:
                    fcntl.flock(lock, fcntl.LOCK_EX | fcntl.LOCK_NB)
                except BlockingIOError:
                    return
                if owner(json.loads(subprocess.check_output(["gh", "api", "user"], timeout=6))):
                    execute(rev)
            return


if __name__ == "__main__":
    os.umask(0o077)
    tick()
