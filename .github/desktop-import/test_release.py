import base64
import hashlib
import io
import json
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
            "actions/artifacts/21": self.artifact,
            "actions/artifacts/1": dict(self.artifact, id=1, name="other"),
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

    def test_transport(self):
        scope = base64.urlsafe_b64encode(b'{"scp":"Actions.Results:run:job"}').decode()
        env = dict(ACTIONS_RUNTIME_TOKEN=f"test.{scope}.test",
                   ACTIONS_RESULTS_URL="https://results-receiver.actions.githubusercontent.com/")
        with patch.dict(release.ENV, env), patch.object(release.http.client, "HTTPSConnection") as connection:
            client = connection.return_value
            for method, fields in [("CreateArtifact", dict(version=4)),
                                   ("FinalizeArtifact", dict(size="121", hash="sha256:"+"3"*64))]:
                for status, body in [(302, b'{"ok":true}'), (200, b'{"ok":false}'), (200, b'invalid'),
                                     (200, b'{"ok":true}')]:
                    response = io.BytesIO(body)
                    response.status = status
                    client.getresponse.return_value = response
                    if status == 200 and body == b'{"ok":true}':
                        release.artifact_service(method, **fields)
                    else:
                        with self.assertRaises(ValueError):
                            release.artifact_service(method, **fields)
                    self.assertEqual(client.request.call_args.args[1],
                                     "/twirp/github.actions.results.api.v1.ArtifactService/" + method)
                    self.assertEqual(json.loads(client.request.call_args.kwargs["body"]),
                                     dict(fields, workflow_run_backend_id="run", workflow_job_run_backend_id="job",
                                          name="incoming-mac"))

    def test_publish(self):
        rev = self.rev
        mod = rev.artifact("mod-jar")
        dmg = hashlib.sha256(b"app").hexdigest()
        row = dict(self.rows[0], context=rev.receipt(mod), description="a"*64 + ":125:" + dmg)
        self.rows.append(row)
        self.paths["actions/runs/12/artifacts?name=reviewed-mac"] = dict(
            total_count=1, artifacts=[dict(self.artifact, id=43, name="reviewed-mac")])
        env = dict(SOURCE="reviewed-mac", PHASE="publish", EXPECTED=dmg, GITHUB_RUN_ATTEMPT="1",
                   MOD_ID="21", REVIEWED_ID="43", RECEIPT=row["description"])
        with tempfile.TemporaryDirectory() as tmp, patch.dict(release.ENV, env), patch.object(release, "output"):
            directory = Path(tmp)
            (directory / rev.name).write_bytes(b"app")
            release.check_selection(rev, directory)
            for obj, key, bad in [(release.ENV, "GITHUB_RUN_ATTEMPT", "2"), (release.ENV, "EXPECTED", "wrong"),
                                  (release.ENV, "MOD_ID", "1"), (release.ENV, "REVIEWED_ID", "45"),
                                  (row, "creator", dict(id=1, type="User")), (row, "description", "changed"),
                                  (self.target, "sha", "moved")]:
                with self.subTest(key=key), patch.dict(obj, {key: bad}), self.assertRaises(ValueError):
                    release.check_selection(rev, directory)
            (directory / "extra.dmg").write_bytes(b"other")
            with self.assertRaises(ValueError):
                release.check_selection(rev, directory)

    def test_hosted_rerun(self):
        self.run["run_attempt"] = 2
        self.paths["actions/runs/12/artifacts?name=mod-jar"] = dict(
            total_count=2, artifacts=[dict(self.artifact, id=19), self.artifact])
        with self.assertRaises(ValueError):
            self.rev.artifact("mod-jar")
        env = dict(SOURCE="desktop-macos-26", MOD_ID="21", GITHUB_RUN_ATTEMPT="2",
                   EXPECTED=hashlib.sha256(b"hosted").hexdigest())
        with tempfile.TemporaryDirectory() as tmp, patch.dict(release.ENV, env), patch.object(release, "output"):
            directory = Path(tmp)
            (directory / self.rev.name).write_bytes(b"hosted")
            for phase in ("select", "publish"):
                release.ENV["PHASE"] = phase
                release.check_selection(self.rev, directory)
                for obj, key, bad in [(self.artifact, "id", 19), (self.artifact, "expired", True),
                                      (self.artifact["workflow_run"], "head_sha", "stale"),
                                      (self.artifact["workflow_run"], "id", 9)]:
                    with self.subTest(key=key), patch.dict(obj, {key: bad}), self.assertRaises(ValueError):
                        release.check_selection(self.rev, directory)

    def test_timeout(self):
        mod = self.rev.artifact("mod-jar")
        with patch.object(release.time, "monotonic", side_effect=[0, 1, 722]), \
                patch.object(release.time, "sleep"), self.assertRaises(ValueError):
            release.receive(self.rev, mod, Path("."), self.rev.records())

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
                out.assert_any_call("digest", dmg)
                out.assert_any_call("receipt", row["description"])
                self.assertEqual((path / rev.name).read_bytes(), data)


if __name__ == "__main__":
    unittest.main()
