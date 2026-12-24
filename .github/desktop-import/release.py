"""Receive one owner-authorized DMG into a tag run or a publish-disabled main rehearsal."""
import base64
import hashlib
import http.client
import json
import os
import re
import shutil
import subprocess
import time
from datetime import datetime, timedelta, timezone
import zipfile
from pathlib import Path

REPO = "repos/GA16-24/Litescape"
OWNER = 207302983
ROOT = Path(__file__).resolve().parent
ENV = os.environ


def require(condition):
    if not condition:
        raise ValueError("Missing or conflicting evidence")


def api(path):
    return json.loads(subprocess.check_output(["gh", "api", "-H", "Cache-Control: no-cache",
                                              f"{REPO}/{path}"], timeout=15))


class Release:
    def __init__(self, run, sha, mode, version):
        require(mode in ("tag", "rehearsal") and re.fullmatch(r"\d+\.\d+\.\d+", version))
        self.run, self.sha, self.mode, self.version = run, sha, mode, version
        self.ref = "desktop-v" + version if mode == "tag" else "main"
        self.context = f"litescape/mac/{mode}/{run}/1/"
        self.name = f"Litescape-{version}-mac-universal.dmg"

    def check_refs(self):
        refs = ["tags/" + self.ref, "tags/v" + self.version] if self.mode == "tag" else ["heads/main"]
        for ref in refs:
            target = api("git/ref/" + ref)["object"]
            require(target["type"] == "commit" and target["sha"] == self.sha)

    def current(self):
        run = api(f"actions/runs/{self.run}")
        require(run["id"] == self.run and run["workflow_id"] == 430292713 and run["run_attempt"] == 1
                and run["status"] == "in_progress" and run["head_sha"] == self.sha
                and run["head_branch"] == self.ref and run["head_repository"]["id"] == 1470984325
                and run["actor"]["id"] == run["triggering_actor"]["id"] == OWNER
                and run["event"] == ("push" if self.mode == "tag" else "workflow_dispatch"))
        self.check_refs()

    def records(self):
        rows = api(f"commits/{self.sha}/statuses?per_page=100")
        require(len(rows) < 100)
        found = {}
        for row in rows:
            key = row["context"]
            if key.casefold().startswith(self.context):
                require(key.startswith(self.context) and key not in found and row["state"] == "success"
                        and row["creator"]["type"] == "User" and row["creator"]["id"] == OWNER)
                found[key] = row["description"]
        return found

    def artifact(self, name):
        page = api(f"actions/runs/{self.run}/artifacts?name={name}")
        if not page["total_count"]:
            return None
        item, = page["artifacts"]
        require(page["total_count"] == 1)
        return self.validate(item, name)

    def by_id(self, name, number):
        item = api(f"actions/artifacts/{number}")
        require(item["id"] == number)
        return self.validate(item, name)

    def validate(self, item, name):
        source = item["workflow_run"]
        require(item["name"] == name and not item["expired"]
                and source["id"] == self.run and source["head_sha"] == self.sha
                and source["repository_id"] == source["head_repository_id"] == 1470984325
                and re.fullmatch("sha256:[0-9a-f]{64}", item["digest"]))
        return {key: item[key] for key in ("id", "size_in_bytes", "digest")}

    def receipt(self, mod):
        return self.context + "verified/" + str(mod["id"]) + "/" + mod["digest"][7:]


def artifact_service(method, **fields):
    # Same Results service as actions/upload-artifact. A protocol change selects hosted coverage.
    token = ENV["ACTIONS_RUNTIME_TOKEN"]
    scope = json.loads(base64.urlsafe_b64decode(token.split(".")[1] + "==="))["scp"]
    ids, = [s for s in scope.split() if s.startswith("Actions.Results:")]
    _, run, job = ids.split(":")
    data = dict(workflow_run_backend_id=run, workflow_job_run_backend_id=job, name="incoming-mac", **fields)
    require(ENV["ACTIONS_RESULTS_URL"].rstrip("/") == "https://results-receiver.actions.githubusercontent.com")
    # Never forward runtime authorization to a redirect.
    client = http.client.HTTPSConnection("results-receiver.actions.githubusercontent.com", timeout=15)
    try:
        client.request("POST", "/twirp/github.actions.results.api.v1.ArtifactService/" + method,
                       body=json.dumps(data).encode(),
                       headers={"Authorization": "Bearer " + token, "Content-Type": "application/json"})
        response = client.getresponse()
        require(response.status == 200)
        result = json.load(response)
    finally:
        client.close()
    require(result["ok"] is True)
    return result


def output(key, value):
    with open(ENV["GITHUB_OUTPUT"], "a") as out:
        print(f"{key}={value}", file=out)


def prepare(rev, mod, temp):
    expiry = datetime.now(timezone.utc) + timedelta(days=1)
    ticket = artifact_service("CreateArtifact", version=4, expires_at=expiry.strftime("%Y-%m-%dT%H:%M:%SZ"))
    url = ticket.get("signed_upload_url") or ticket["signedUploadUrl"]
    body = json.dumps([rev.run, rev.sha, rev.mode, mod["id"], mod["digest"], url]).encode()
    subprocess.run(["openssl", "cms", "-encrypt", "-binary", "-aes256", "-outform", "DER",
                    "-out", str(temp / "ticket.cms"), "-recip", str(ROOT / "recipient.pem"),
                    "-keyopt", "rsa_padding_mode:oaep"], input=body, check=True, timeout=10)
    output("ready", "true")


def receive(rev, mod, temp, approval):
    deadline = time.monotonic() + 720
    key = rev.receipt(mod)
    rows = approval
    while time.monotonic() < deadline:
        rows = rev.records()
        if rows != approval:
            break
        time.sleep(10)
    if rows == approval:
        print("Timed out waiting for the reviewed receipt.")
    require(set(rows) == set(approval) | {key} and rows[rev.context + "approval"] == rev.sha)
    checksum, length, dmg = rows[key].split(":")
    require(re.fullmatch("[0-9a-f]{64}", checksum) and re.fullmatch("[0-9a-f]{64}", dmg)
            and length.isdecimal() and 0 < int(length) < 750_000_000)
    rev.current()
    require(rev.artifact("mod-jar") == mod and time.monotonic() < deadline)
    artifact_service("FinalizeArtifact", size=length, hash="sha256:" + checksum)
    item = rev.artifact("incoming-mac")
    require(item["digest"] == "sha256:" + checksum and item["size_in_bytes"] == int(length))
    archive = temp / "incoming.zip"
    with archive.open("xb") as stream:
        subprocess.run(["gh", "api", f"{REPO}/actions/artifacts/{item['id']}/zip"],
                       stdout=stream, check=True, timeout=100)
    require(digest(archive) == checksum)
    with zipfile.ZipFile(archive) as files:
        entry, = files.infolist()
        require(entry.filename == rev.name and entry.compress_type == zipfile.ZIP_STORED
                and 0 < entry.file_size < int(length))
        dest = temp / rev.name
        with files.open(entry) as source, dest.open("xb") as target:
            shutil.copyfileobj(source, target)
    require(digest(dest) == dmg)
    rev.current()
    require(rev.artifact("mod-jar") == mod and rev.records() == rows and time.monotonic() < deadline)
    print(f"Verified {rev.mode} {rev.sha} using mod artifact {mod['id']}, DMG SHA-256 {dmg}")
    output("digest", dmg)
    output("receipt", rows[key])


def digest(path):
    with path.open("rb") as stream:
        return hashlib.file_digest(stream, "sha256").hexdigest()


def check_selection(rev, directory):
    source = ENV["SOURCE"]
    require(source in ("desktop-macos-26", "reviewed-mac"))
    files = [file for file in directory.iterdir() if file.suffix.lower() == ".dmg"]
    require(files == [directory / rev.name] and not files[0].is_symlink() and files[0].stat().st_size > 0)
    dmg = digest(files[0])
    # A run can retain multiple same-name artifacts from earlier attempts.
    mod = rev.by_id("mod-jar", int(ENV["MOD_ID"]))
    if source == "reviewed-mac":
        require(ENV["GITHUB_RUN_ATTEMPT"] == "1" and ENV["EXPECTED"] == dmg)
        require(rev.artifact(source)["id"] == int(ENV["REVIEWED_ID"]))
        require(rev.records() == {rev.context + "approval": rev.sha, rev.receipt(mod): ENV["RECEIPT"]})
        require(ENV["RECEIPT"].split(":")[-1] == dmg)
        rev.current()
    elif rev.mode == "tag":
        rev.check_refs()
    if ENV["PHASE"] == "publish":
        require(rev.mode == "tag" and ENV["EXPECTED"] == dmg)
    print(f"Selected {source} with SHA-256 {dmg}")
    output("digest", dmg)


if __name__ == "__main__":
    phase = ENV["PHASE"]
    mode = "tag" if ENV["GITHUB_EVENT_NAME"] == "push" else "rehearsal"
    version = json.loads(Path("desktop/package.json").read_text())["version"]
    rev = Release(int(ENV["GITHUB_RUN_ID"]), ENV["GITHUB_SHA"], mode, version)
    if phase in ("select", "publish"):
        try:
            check_selection(rev, Path("mac" if phase == "select" else "dist"))
        except Exception:
            raise SystemExit("Stale or incomplete Mac selection. Re-run all jobs for hosted coverage.") from None
    else:
        stage = "revision or mod artifact"
        try:
            temp = Path(ENV["RUNNER_TEMP"])
            approval = {rev.context + "approval": rev.sha}
            rev.current()
            mod = rev.artifact("mod-jar")
            require(mod is not None)
            if phase == "prepare":
                stage = "missing or conflicting approval"
                require(rev.records() == approval)
                stage = "staging reservation"
                prepare(rev, mod, temp)
            elif phase == "receive":
                stage = "receipt or archive verification"
                receive(rev, mod, temp, approval)
        except Exception:
            # Exceptions can contain signed URLs. Log only the fixed stage name.
            print(f"Hosted macOS selected during {stage}.")
