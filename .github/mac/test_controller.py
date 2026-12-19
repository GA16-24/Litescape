import copy
import json
import os
import runpy
import tempfile
import unittest
from datetime import datetime, timezone
from pathlib import Path
from unittest.mock import patch

import controller
import receipt

OWNER = {"type": "User", "id": receipt.OWNER}
REPO = {"id": receipt.REPO_ID}
REV = receipt.Revision(13, 456, "a" * 40, "b" * 40, "c" * 40)
PR = {"number": REV.pr, "user": OWNER, "state": "open", "draft": False, "mergeable": True,
      "head": {"ref": "topic/branch", "sha": REV.head, "repo": REPO},
      "base": {"ref": "main", "sha": REV.base, "repo": REPO},
      "merge_commit_sha": REV.merge, "labels": [{"name": "vouch:trusted"}]}
RUN = {"event": "pull_request", "workflow_id": 430049665, "status": "in_progress", "id": REV.run,
       "run_attempt": 1, "actor": OWNER, "triggering_actor": OWNER, "head_repository": REPO,
       "pull_requests": [PR], "display_title": f"PR 13 merge {REV.merge}",
       "head_branch": PR["head"]["ref"], "head_sha": REV.head}
ACTIVITY = {"id": 789, "ref": "refs/heads/topic/branch", "actor": OWNER, "after": REV.head, "activity_type": "push"}
STATUS = {"context": "litescape/browsers/13/456/1", "description": REV.merge + "/789",
          "creator": OWNER, "state": "success"}
JOB = {"name": "Hosted web checks", "head_sha": REV.head, "run_id": REV.run, "run_attempt": 1,
       "status": "queued", "started_at": None, "completed_at": None, "steps": []}
LOOKUP = {"name": "Check for a completed Mac browser run", "status": "pending"}


def stamp(seconds):
    return datetime.fromtimestamp(seconds, timezone.utc).isoformat()


class Routing(unittest.TestCase):
    def setUp(self):
        self.pr = copy.deepcopy(PR)
        self.activity = copy.deepcopy(ACTIVITY)
        self.statuses = []
        self.jobs = [dict(JOB)]
        self.runs = [dict(RUN, created_at=stamp(0))]
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        for target, value in (("controller.ROOT", Path(tmp.name)), ("controller.LOCK", Path(tmp.name) / "lock"),
                              ("controller.time.time", lambda: 120), ("controller.signed_in", lambda: True)):
            mock = patch(target, value)
            mock.start()
            self.addCleanup(mock.stop)
        for module in (receipt, controller):
            mock = patch.object(module, "api", self.api)
            mock.start()
            self.addCleanup(mock.stop)

    def api(self, path, **fields):
        if path == "pulls/13":
            return self.pr
        if path == "activity?per_page=1&ref=refs%2Fheads%2Ftopic%2Fbranch":
            return [self.activity]
        if path == "actions/runs/456":
            return self.runs[-1]
        if path == "actions/workflows/ci.yml/runs?event=pull_request&per_page=5":
            return {"workflow_runs": self.runs}
        if path == "actions/runs/456/attempts/1/jobs?per_page=100":
            return {"jobs": self.jobs, "total_count": len(self.jobs)}
        if path.startswith(f"commits/{REV.head}/statuses?per_page=100"):
            page = int(path.split("&page=")[1]) if "&page=" in path else 1
            start = (page - 1) * 100
            return self.statuses[start:start+100]
        self.assertEqual(path, f"statuses/{REV.head}")
        self.statuses.append(dict(fields, creator=OWNER))

    def test_run(self):
        self.assertEqual(controller.candidate(RUN), REV)
        for change in ({"run_attempt": 2}, {"workflow_id": 123}, {"event": "push"}, {"head_repository": {"id": 3}},
                       {"actor": {"id": 0}}, {"triggering_actor": {"id": 0}}, {"pull_requests": []},
                       {"display_title": f"PR 14 merge {REV.merge}"}, {"status": "completed"}):
            self.assertIsNone(controller.candidate(dict(RUN, **change)))

    def test_live_request(self):
        for change in ({"user": {"id": 1}}, {"state": "closed"}, {"merge_commit_sha": REV.head},
                       {"head": dict(PR["head"], repo={"id": 42})}, {"head": dict(PR["head"], sha=REV.base)},
                       {"base": dict(PR["base"], sha=REV.head)}, {"labels": []},
                       {"labels": PR["labels"] + [{"name": "vouch:local"}]}):
            self.pr = dict(PR, **change)
            self.assertIsNone(REV.request())
        self.pr = PR
        for change in ({"actor": {"id": 2}}, {"actor": dict(OWNER, type="Bot")}, {"after": REV.base},
                       {"ref": "refs/heads/main"}, {"activity_type": "branch_deletion"}):
            self.activity = dict(ACTIVITY, **change)
            self.assertIsNone(REV.request())

    def test_replay(self):
        for change in ({"creator": {"id": 1}}, {"context": "litescape/browsers/13/456/2"},
                       {"context": "litescape/browsers/13/457/1"}, {"description": REV.merge + "/788"}):
            self.statuses = [dict(STATUS, **change)]
            self.assertIsNone(REV.result())
        self.statuses = [STATUS]
        self.activity["id"] += 1
        self.assertIsNone(REV.result())

    def test_terminal_result(self):
        for result in ("success", "failure", None):
            self.statuses.clear()
            with patch("controller.source", return_value=True), patch("controller.guest", return_value=result) as guest:
                controller.tick()
                guest.assert_called_once()
            (controller.ROOT / "attempts" / str(REV.run)).unlink()
            self.assertEqual(REV.result(), result)
        self.assertFalse(self.statuses, "offline VM must leave CI hosted")

    def test_failure_after_both_browser_lookups(self):
        self.assertIsNone(REV.result())
        self.assertIsNone(REV.result())
        self.statuses = [dict(STATUS, state="failure")]
        self.assertEqual(REV.result(), "failure")
        self.activity["id"] += 1
        self.assertEqual(REV.result(), "failure")
        self.activity["id"] -= 1
        self.statuses.insert(0, dict(STATUS, creator={"id": 3}))
        self.assertEqual(REV.result(), "failure")

    def test_failure_survives_changed_base_and_unknown_mergeability(self):
        for change in ({"base": dict(PR["base"], sha=REV.head)}, {"mergeable": None}):
            with self.subTest(change=change):
                self.pr = dict(PR, **change)
                self.statuses = [STATUS]
                self.assertIsNone(REV.result())
                self.statuses = [dict(STATUS, state="failure")]
                self.assertEqual(REV.result(), "failure")

    def test_failure_on_second_page(self):
        self.statuses = [dict(STATUS, context="other")] * 100 + [dict(STATUS, state="failure")]
        self.assertEqual(REV.result(), "failure")

    def test_final_gate_after_main_moves(self):
        self.pr["base"]["sha"] = REV.head
        self.statuses = [dict(STATUS, context="other")] * 100 + [dict(STATUS, state="failure")]

        def gh(args, **kwargs):
            return json.dumps(self.api(args[-1].split("/", 3)[-1])).encode()

        for attempt in ("1", "2"):
            env = dict(PR="13", GITHUB_RUN_ID="456", GITHUB_RUN_ATTEMPT=attempt,
                       HEAD_SHA=REV.head, BASE_SHA=REV.base, GITHUB_SHA=REV.merge)
            with self.subTest(attempt=attempt), patch.dict(os.environ, env), patch("subprocess.check_output", gh):
                with self.assertRaisesRegex(SystemExit, "Mac mini browser tests failed"):
                    runpy.run_path(receipt.__file__, run_name="__main__")

    def test_unrelated_failures_are_ignored(self):
        for change in ({"description": REV.base + "/789"}, {"description": None}, {"creator": {"id": 3}},
                       {"context": "litescape/browsers/13/457/1"}):
            self.statuses = [dict(STATUS, state="failure", **change)]
            self.assertIsNone(REV.result())

    def test_push_during_run(self):
        def push(_):
            self.pr["head"]["sha"] = REV.base
            return "success"

        with patch.object(controller, "source", return_value=True), patch.object(controller, "guest", push):
            controller.tick()
        self.assertFalse(self.statuses)

    def test_late_label_on_first_attempts(self):
        # #533–535, seconds from trigger. #535 was cancelled during installation.
        for label, created, start in [(58, 50, 71), (115, 44, 112), (29, 18, 44)]:
            with self.subTest(label=label), patch.object(controller, "source", return_value=True), \
                    patch.object(controller, "guest", return_value="success") as guest:
                self.statuses.clear()
                self.pr["labels"] = []
                self.jobs = [dict(JOB)]
                with patch("controller.time.time", return_value=created):
                    controller.tick()
                guest.assert_not_called()
                self.pr["labels"] = PR["labels"]
                if label >= start:
                    self.jobs = [dict(JOB, status="in_progress", started_at=stamp(start), steps=[LOOKUP])]
                with patch("controller.time.time", return_value=label + 10):
                    controller.tick()
                guest.assert_called_once()
                self.assertEqual(REV.result(), "success")
                (controller.ROOT / "attempts" / str(REV.run)).unlink()

    def test_no_opportunity(self):
        started = dict(JOB, status="in_progress", started_at=stamp(110), steps=[LOOKUP])
        for jobs in ([], [JOB, JOB], [dict(JOB, status="completed")], [dict(JOB, run_attempt=2)],
                     [dict(JOB, completed_at=stamp(119))], [dict(started, steps=[])],
                     [dict(started, steps=[LOOKUP, {"name": "Install", "status": "in_progress"}])],
                     [dict(JOB, head_sha=REV.base)], [dict(JOB, run_id=457)],
                     [dict(started, started_at=stamp(94))], [dict(started, steps=[dict(LOOKUP, status="in_progress")])],
                     [dict(started, steps=[dict(LOOKUP, status="completed")])]):
            self.jobs = jobs
            self.assertFalse(controller.opportunity(REV, stamp(0)))
        self.jobs = [JOB]
        self.assertFalse(controller.opportunity(REV, stamp(-181)))
        self.assertFalse(controller.opportunity(REV, stamp(121)))

    def test_busy_then_available(self):
        with patch("controller.source", return_value=True), patch("controller.guest", return_value="success") as guest:
            with patch("controller.fcntl.flock", side_effect=BlockingIOError):
                controller.tick()
            guest.assert_not_called()
            controller.tick()
            controller.tick()
            guest.assert_called_once()

    def test_push_during_preparation(self):
        def prepare(*args):
            self.activity["id"] += 1
            return True

        with patch("controller.source", prepare), patch("controller.guest") as guest:
            controller.tick()
            guest.assert_not_called()

    def test_outage_after_failure(self):
        def offline(path, **fields):
            if fields:
                raise OSError
            return self.api(path)

        with patch("controller.source", return_value=True), patch("controller.guest", return_value="failure") as guest:
            with patch("controller.api", offline), self.assertRaises(OSError):
                controller.tick()
            self.jobs = [dict(JOB, status="completed")]
            controller.tick()
            controller.tick()
            guest.assert_called_once()
            self.assertEqual(len(self.statuses), 1)
            self.assertEqual(REV.result(), "failure")

    def test_recheck_after_preparation(self):
        def prepare(*args):
            self.jobs = [dict(JOB, status="completed")]
            return True

        with patch.object(controller, "source", prepare), patch.object(controller, "guest") as guest:
            controller.tick()
            guest.assert_not_called()

    def test_unknown_mergeability_retains_failure_across_polls(self):
        def fail(_):
            self.pr["mergeable"] = None
            return "failure"

        with patch("controller.source", return_value=True), patch("controller.guest", side_effect=fail) as guest:
            controller.tick()
            controller.tick()
            self.assertFalse(self.statuses)
            self.pr["mergeable"] = True
            controller.tick()
            controller.tick()
            guest.assert_called_once()
            self.assertEqual(len(self.statuses), 1)
            self.assertEqual(REV.result(), "failure")

    def test_retry_rejects_changed_push_and_partial_rerun(self):
        with patch("controller.source", return_value=True), patch("controller.guest", return_value="failure") as guest:
            with patch("controller.publish", side_effect=OSError), self.assertRaises(OSError):
                controller.tick()
            self.activity["id"] += 1
            controller.tick()
            self.runs[0]["run_attempt"] = 2
            controller.tick()
            guest.assert_called_once()
            self.assertFalse(self.statuses)

    def test_newer_job_does_not_hide_older_work_or_delay_failure_retry(self):
        self.runs.insert(0, dict(RUN, id=457, created_at=stamp(10)))
        newer = dict(JOB, run_id=457, status="completed")

        def jobs(path, **fields):
            if path == "actions/runs/457/attempts/1/jobs?per_page=100":
                if newer["status"] == "queued":
                    self.assertEqual(REV.result(), "failure")
                return {"jobs": [newer], "total_count": 1}
            if fields and newer["status"] == "completed":
                raise OSError
            return self.api(path, **fields)

        with patch("controller.api", jobs), patch("controller.source", return_value=True), \
                patch("controller.guest", return_value="failure") as guest:
            with self.assertRaises(OSError):
                controller.tick()
            guest.assert_called_once()
            newer["status"] = "queued"
            with patch("controller.fcntl.flock", side_effect=BlockingIOError):
                controller.tick()
            self.assertEqual(REV.result(), "failure")

    def test_failure_after_window_is_still_published(self):
        def fail(_):
            self.jobs = [dict(JOB, status="completed")]
            clock.return_value = 301
            return "failure"

        with patch("controller.time.time", return_value=299) as clock, \
                patch("controller.source", return_value=True), patch("controller.guest", fail):
            controller.tick()
        self.assertEqual(REV.result(), "failure")

    def test_outage_does_not_restart_guest(self):
        with patch.object(controller, "source", return_value=True), patch.object(controller, "guest", side_effect=OSError) as guest:
            with self.assertRaises(OSError):
                controller.tick()
            controller.tick()
            guest.assert_called_once()
        self.assertFalse(self.statuses)


if __name__ == "__main__":
    unittest.main()
