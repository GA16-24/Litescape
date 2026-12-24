"""Fail to hosted macOS unless the owner verified this run's merge and mod artifact."""
import json
import os
import re
import subprocess
import time
from dataclasses import dataclass
from urllib.parse import quote

REPO = "repos/GA16-24/Litescape"
ID = 1470984325


def api(path):
    return json.loads(subprocess.check_output(
        ["gh", "api", "--hostname", "github.com", "-H", "Cache-Control: no-cache", f"{REPO}/{path}"], timeout=10))


def owner(user):
    return user["type"] == "User" and user["id"] == 207302983


@dataclass(frozen=True)
class Desktop:
    pr: int
    run: int
    head: str
    base: str
    merge: str

    @property
    def context(self):
        return f"litescape/desktop/v1/{self.pr}/{self.run}/1"

    def definitions(self, ref):
        files = api(f"contents/.github?ref={ref}")
        return {name: next(item["sha"] for item in files if item["name"] == name)
                for name in ("desktop.py", "workflows")}

    def current(self):
        pull = api(f"pulls/{self.pr}")
        head, base = pull["head"], pull["base"]
        run = api(f"actions/runs/{self.run}")
        ref = "refs/heads/" + head["ref"]
        event, = api("activity?per_page=1&ref=" + quote(ref, safe=""))
        if (pull["state"] == "open" and not pull["draft"] and pull["mergeable"] is True
                and owner(pull["user"]) and base["ref"] == "main" and base["sha"] == self.base
                and head["repo"]["id"] == base["repo"]["id"] == ID and head["sha"] == self.head
                and pull["merge_commit_sha"] == self.merge
                and run["event"] == "pull_request" and run["workflow_id"] == 430292713
                and run["id"] == self.run and run["run_attempt"] == 1 and run["status"] in {"queued", "in_progress"}
                and run["head_repository"]["id"] == ID and run["head_branch"] == head["ref"]
                and run["head_sha"] == self.head and owner(run["actor"]) and owner(run["triggering_actor"])
                and run["display_title"] == f"Desktop PR {self.pr} merge {self.merge}"
                and event["ref"] == ref and event["after"] == self.head and owner(event["actor"])
                and event["activity_type"] in {"push", "branch_creation", "force_push"}
                and type(event["id"]) is int and event["id"] > 0
                and self.definitions(self.base) == self.definitions(self.merge)):
            return f"{self.merge}/{event['id']}"

    def artifact(self):
        page = api(f"actions/runs/{self.run}/artifacts")
        if page["total_count"] == 0:
            return None
        item, = page["artifacts"]
        source = item["workflow_run"]
        if (page["total_count"] != 1 or item["expired"] or item["name"] != "mod-jar"
                or source["id"] != self.run or source["head_sha"] != self.head
                or source["repository_id"] != ID or source["head_repository_id"] != ID
                or not re.fullmatch("sha256:[a-f0-9]{64}", item["digest"])):
            raise ValueError("Unverified mod artifact")
        return {key: item[key] for key in ("id", "digest", "size_in_bytes")}

    def records(self):
        # Ambiguous or truncated status history is ineligible.
        rows = api(f"commits/{self.head}/statuses?per_page=100")
        if len(rows) >= 100:
            raise ValueError("Incomplete status history")
        # GitHub treats contexts case-insensitively. Count every variant but accept only canonical spelling.
        return [row for row in rows if row["context"].casefold().startswith(self.context + "/")]

    def verified(self):
        deadline = time.monotonic() + 480
        records = self.records()
        if not records:
            return False
        request = self.current()
        if not request:
            return False
        artifact = self.artifact()
        if not artifact:
            return False
        while time.monotonic() < deadline:
            if any(not owner(row["creator"]) or row["description"] != request or row["state"] != "success"
                   for row in records):
                return False
            contexts = sorted(row["context"] for row in records)
            approval = self.context + "/approval"
            if contexts == [approval, self.context + "/verified/" + str(artifact["id"])]:
                return (self.artifact() == artifact and self.current() == request
                        and self.records() == records and time.monotonic() < deadline)
            if contexts != [approval]:
                return False
            if time.monotonic() + 10 >= deadline:
                return False
            time.sleep(10)
            records = self.records()
        return False


if __name__ == "__main__":
    env = os.environ
    revision = Desktop(int(env["PR"]), int(env["GITHUB_RUN_ID"]), env["HEAD_SHA"], env["BASE_SHA"], env["GITHUB_SHA"])
    if not revision.verified():
        raise SystemExit(1)
    print("Verified universal DMG and packaged startup for", revision.merge)
