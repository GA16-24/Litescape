import hashlib
import tempfile
import unittest
import zipfile
from pathlib import Path
from unittest.mock import patch

import release

SHA = "c" * 40
OWNER = {"id": release.OWNER, "type": "User"}


class Routing(unittest.TestCase):
    def setUp(self):
        self.rev = rev = release.Release(12, SHA, "tag", "0.6.2")
        self.run = dict(id=12, workflow_id=430292713, run_attempt=1, status="in_progress", head_sha=SHA,
                        head_branch=rev.ref, head_repository=dict(id=1470984325), actor=OWNER,
                        triggering_actor=OWNER, event="push")
        self.target = dict(type="commit", sha=SHA)
        self.rows = [dict(context=rev.context + "approval", creator=OWNER, description=SHA, state="success")]
        self.artifact = dict(id=21, name="mod-jar", size_in_bytes=30, digest="sha256:" + "f"*64, expired=False,
                             workflow_run=dict(id=12, head_sha=SHA, repository_id=1470984325,
                                               head_repository_id=1470984325))
        self.paths = {
            "actions/runs/12": self.run,
            "git/ref/tags/desktop-v0.6.2": dict(object=self.target),
            "git/ref/tags/v0.6.2": dict(object=self.target.copy()),
            "git/ref/heads/main": dict(object=self.target.copy()),
            f"commits/{SHA}/statuses?per_page=100": self.rows,
            "actions/runs/12/artifacts?name=mod-jar": dict(total_count=1, artifacts=[self.artifact]),
        }
        mock = patch.object(release, "api", side_effect=self.paths.__getitem__)
        mock.start()
        self.addCleanup(mock.stop)

    def test_identity(self):
        self.rev.current()
        for obj, key, wrong in [(self.run, "actor", {"id": 1}), (self.run, "triggering_actor", {"id": 2}),
                                (self.run, "event", "pull_request"), (self.run, "run_attempt", 2),
                                (self.run, "status", "completed"), (self.run, "head_sha", "other"),
                                (self.run, "workflow_id", 1), (self.target, "type", "tag"),
                                (self.paths["git/ref/tags/v0.6.2"]["object"], "sha", "moved")]:
            with self.subTest(key=key), patch.dict(obj, {key: wrong}), self.assertRaises(ValueError):
                self.rev.current()
        rehearsal = release.Release(12, SHA, "rehearsal", "0.6.2")
        with self.assertRaises(ValueError):
            rehearsal.current()
        self.run.update(event="workflow_dispatch", head_branch="main")
        rehearsal.current()
        self.assertEqual(rehearsal.records(), {})

    def test_conflicts(self):
        row, = self.rows
        for conflict in [row, dict(row, context=row["context"].upper()), dict(row, creator={"id": 4})]:
            self.rows.append(conflict)
            with self.assertRaises(ValueError):
                self.rev.records()
            self.rows.pop()
        self.rows *= 100
        with self.assertRaises(ValueError):
            self.rev.records()

    def test_receive(self):
        rev = self.rev
        mod = rev.artifact("mod-jar")
        approval = rev.records()
        data = b"test installer"
        dmg = hashlib.sha256(data).hexdigest()
        with tempfile.TemporaryDirectory() as tmp:
            path = Path(tmp)
            with zipfile.ZipFile(path / "stage", "w") as z:
                z.writestr(rev.name, data)
            buf = (path / "stage").read_bytes()
            checksum = hashlib.sha256(buf).hexdigest()
            item = dict(self.artifact, id=77, name="incoming-mac", size_in_bytes=len(buf), digest="sha256:" + checksum)
            self.paths["actions/runs/12/artifacts?name=incoming-mac"] = dict(total_count=1, artifacts=[item])
            row = dict(self.rows[0], context=rev.receipt(mod), description=f"{checksum}:{len(buf)}:{dmg}")
            self.rows.append(row)
            with patch.object(release, "artifact_service"), patch.object(release, "output") as out, \
                    patch.object(release.subprocess, "run", side_effect=lambda *a, **kw: kw["stdout"].write(buf)):
                for obj, key, bad in [(row, "description", row["description"][:-64] + "a"*64),
                                      (row, "context", rev.context+"verified/123"),
                                      (self.artifact, "id", 88), (self.artifact, "expired", True),
                                      (item, "digest", "sha256:"+"1"*64), (item["workflow_run"], "id", 345)]:
                    with self.subTest(key=key), patch.dict(obj, {key: bad}), self.assertRaises(ValueError):
                        rev_dir = Path(tempfile.mkdtemp(dir=tmp))
                        release.receive(rev, mod, rev_dir, approval)
                    out.assert_not_called()
                release.receive(rev, mod, path, approval)
                out.assert_called_once_with("digest", dmg)
                self.assertEqual((path / rev.name).read_bytes(), data)


if __name__ == "__main__":
    unittest.main()
