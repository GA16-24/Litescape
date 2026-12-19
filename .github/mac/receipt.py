"""Shared by the installed controller and the hosted verifier from the base commit."""
import json
import os
import re
import subprocess
from dataclasses import dataclass
from urllib.parse import quote

REPO = "GA16-24/Litescape"
REPO_ID = 1470984325
OWNER = 207302983


def api(path, **fields):
    args = ["gh", "api", "--hostname", "github.com", "repos/" + REPO + "/" + path]
    if fields:
        args.extend(["--input", "-"])
    raw = subprocess.check_output(args, input=json.dumps(fields).encode() if fields else None, timeout=6)
    return json.loads(raw)


def owner(user):
    return user["id"] == OWNER and user["type"] == "User"


@dataclass(frozen=True)
class Revision:
    pr: int
    run: int
    head: str
    base: str
    merge: str

    @property
    def context(self):
        return f"litescape/browsers/{self.pr}/{self.run}/1"

    def request(self):
        pull = api(f"pulls/{self.pr}")
        head, base = pull["head"], pull["base"]
        labels = {label["name"] for label in pull["labels"]}
        if not (pull["state"] == "open" and not pull["draft"] and owner(pull["user"])
                and head["repo"]["id"] == base["repo"]["id"] == REPO_ID
                and base["ref"] == "main" and base["sha"] == self.base and head["sha"] == self.head
                and pull["mergeable"] is True and pull["merge_commit_sha"] == self.merge
                and "vouch:trusted" in labels and not labels.intersection({"vouch:local", "vouch:untrusted"})):
            return None
        ref = "refs/heads/" + head["ref"]
        event, = api("activity?per_page=1&ref=" + quote(ref, safe=""))
        if (isinstance(event["id"], int) and event["id"] > 0 and event["ref"] == ref and event["after"] == self.head and owner(event["actor"])
                and event["activity_type"] in {"push", "branch_creation", "force_push"}):
            return f"{self.merge}/{event['id']}"
        return None

    def statuses(self):
        page = 1
        while True:
            rows = api(f"commits/{self.head}/statuses?per_page=100&page={page}")
            yield from (s for s in rows if s["context"] == self.context)
            if len(rows) < 100:
                return
            page += 1

    def result(self):
        records = []
        for status in self.statuses():
            # Advancing main can invalidate a pass, but cannot erase this run's failure.
            if (status["state"] == "failure" and owner(status["creator"])
                    and re.fullmatch(rf"{self.merge}/[1-9][0-9]*", status["description"] or "")):
                return "failure"
            records.append(status)
        if len(records) == 1:
            status = records[0]
            if (status["state"] == "success" and owner(status["creator"])
                    and status["description"] and status["description"] == self.request()):
                return "success"
        return None


if __name__ == "__main__":
    env = os.environ
    revision = Revision(int(env["PR"]), int(env["GITHUB_RUN_ID"]), env["HEAD_SHA"], env["BASE_SHA"], env["GITHUB_SHA"])
    inherited = env["GITHUB_RUN_ATTEMPT"] != "1"
    try:
        result = revision.result()
    except (KeyError, ValueError, TypeError, OSError, subprocess.SubprocessError):
        if inherited:
            raise SystemExit("Cannot verify inherited browser results. Re-run all jobs.")
        result = None
    if result == "failure":
        raise SystemExit("The Mac mini browser tests failed. Re-run all jobs for hosted diagnostics.")
    if result == "success":
        print("Verified both browser suites on the Mac mini.")
        with open(env["GITHUB_OUTPUT"], "a") as output:
            print("mac_attempt=1", file=output)
    else:
        print("No verified Mac result. Hosted browser coverage is required.")
