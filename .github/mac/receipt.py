"""Shared by the installed controller and the hosted verifier from the base commit."""
import json
import os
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
        return [s for s in api(f"commits/{self.head}/statuses?per_page=100") if s["context"] == self.context]

    def result(self, inherited=False):
        records = self.statuses()
        if not records:
            return None
        # A partial rerun has no fresh hosted suites to supersede a previous failure.
        if inherited and any(owner(s["creator"]) and s["state"] == "failure" for s in records):
            return "failure"
        request = self.request()
        states = [s["state"] for s in records if owner(s["creator"]) and request and s["description"] == request]
        if "failure" in states:
            return "failure"
        if len(records) == 1 and states == ["success"]:
            return "success"
        return None


if __name__ == "__main__":
    env = os.environ
    revision = Revision(int(env["PR"]), int(env["GITHUB_RUN_ID"]), env["HEAD_SHA"], env["BASE_SHA"], env["GITHUB_SHA"])
    inherited = env["GITHUB_RUN_ATTEMPT"] != "1"
    try:
        result = revision.result(inherited)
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
