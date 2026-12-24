import unittest
from unittest.mock import patch

import desktop

OWNER = dict(type="User", id=207302983)
OTHER = dict(type="Bot", id=207302983)
REPO = dict(id=desktop.ID)


class Routing(unittest.TestCase):
    def setUp(self):
        self.rev = r = desktop.Desktop(7, 22, "a"*40, "b"*40, "c"*40)
        self.head = dict(repo=REPO, ref="feature", sha=r.head)
        self.pull = dict(head=self.head, base=dict(ref="main", repo=REPO, sha=r.base), user=OWNER,
                         draft=False, state="open", mergeable=True, merge_commit_sha=r.merge)
        self.run = dict(id=r.run, event="pull_request", workflow_id=430292713, run_attempt=1,
                        status="in_progress", head_repository=REPO, head_sha=r.head, head_branch="feature",
                        actor=OWNER, triggering_actor=OWNER, display_title=f"Desktop PR 7 merge {r.merge}")
        self.event = dict(id=123, actor=OWNER, activity_type="push", after=r.head, ref="refs/heads/feature")
        self.artifact = dict(id=54, name="mod-jar", expired=False, digest="sha256:" + "e"*64, size_in_bytes=123,
                             workflow_run=dict(id=r.run, head_sha=r.head, repository_id=desktop.ID,
                                               head_repository_id=desktop.ID))
        self.files = [dict(name="desktop.py", sha="v"), dict(name="workflows", sha="w")]
        self.approved = dict(context=r.context+"/approval", state="success", creator=OWNER, description=r.merge+"/123")
        self.result = dict(self.approved, context=r.context+"/verified/54")
        self.rows = [self.result, self.approved]
        self.paths = {
            "pulls/7": self.pull, "actions/runs/22": self.run,
            "activity?per_page=1&ref=refs%2Fheads%2Ffeature": [self.event],
            "actions/runs/22/artifacts": dict(total_count=1, artifacts=[self.artifact]),
            f"contents/.github?ref={r.base}": self.files, f"contents/.github?ref={r.merge}": self.files,
            f"commits/{r.head}/statuses?per_page=100": self.rows,
        }
        mock = patch.object(desktop, "api", side_effect=self.paths.__getitem__)
        mock.start()
        self.addCleanup(mock.stop)

    def test_exact_pair(self):
        self.assertTrue(self.rev.verified())

    def test_fallback(self):
        for item, key, bad in [
            (self.head, "repo", dict(id=555)), (self.head, "sha", "new"), (self.pull, "user", OTHER),
            (self.pull, "merge_commit_sha", "new"), (self.pull, "draft", True), (self.pull, "state", "closed"),
            (self.run, "run_attempt", 2), (self.run, "actor", OTHER), (self.run, "triggering_actor", OTHER),
            (self.run, "event", "push"), (self.run, "display_title", "desktop-v1"),
            (self.event, "actor", dict(id=123, type="User")), (self.event, "id", 456),
            (self.result, "creator", OTHER), (self.result, "state", "failure"), (self.result, "description", "old"),
            (self.approved, "creator", OTHER), (self.artifact, "id", 55),
            (self.paths, f"contents/.github?ref={self.rev.merge}", [self.files[0], dict(name="workflows", sha="x")]),
        ]:
            with self.subTest(key=key), patch.dict(item, {key: bad}):
                self.assertFalse(self.rev.verified())
        self.rows.append(self.result)
        self.assertFalse(self.rev.verified())
        self.rows.clear()
        self.assertFalse(self.rev.verified())

    def test_context_capitalization(self):
        conflict = dict(self.result, context=self.result["context"].upper(), state="failure")
        self.rows.append(conflict)
        self.assertFalse(self.rev.verified())
        self.rows.remove(self.result)
        conflict["state"] = "success"
        self.assertFalse(self.rev.verified())

    def test_timeout_or_completion(self):
        self.rows.remove(self.result)
        with patch.object(desktop.time, "monotonic", side_effect=[0, 481]):
            self.assertFalse(self.rev.verified())
        with patch.object(desktop.time, "sleep", side_effect=lambda _: self.rows.append(self.result)):
            self.assertTrue(self.rev.verified())

    def test_expired_poll_and_slow_revalidation(self):
        self.rows.remove(self.result)
        with patch.object(desktop.time, "monotonic", side_effect=[0, 465, 465, 480]), \
                patch.object(desktop.time, "sleep", side_effect=lambda _: self.rows.append(self.result)):
            self.assertFalse(self.rev.verified())
        with patch.object(desktop.time, "monotonic", side_effect=[0, 479, 481]):
            self.assertFalse(self.rev.verified())

    def test_conflict_during_final_revalidation(self):
        conflict = dict(self.result, state="failure")
        with patch.object(desktop.Desktop, "records", side_effect=[self.rows, [conflict, *self.rows]]):
            self.assertFalse(self.rev.verified())

    def test_revalidate(self):
        with patch.object(desktop.Desktop, "current", side_effect=[self.approved["description"], None]):
            self.assertFalse(self.rev.verified())
        with patch.object(desktop.Desktop, "artifact", side_effect=[self.artifact, dict(self.artifact, digest="new")]):
            self.assertFalse(self.rev.verified())
        self.artifact["expired"] = True
        with self.assertRaises(ValueError):
            self.rev.verified()


if __name__ == "__main__":
    unittest.main()
