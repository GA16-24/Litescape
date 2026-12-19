import copy
import unittest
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


class Routing(unittest.TestCase):
    def setUp(self):
        self.pr = copy.deepcopy(PR)
        self.activity = copy.deepcopy(ACTIVITY)
        self.statuses = []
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
            return RUN
        if path == f"commits/{REV.head}/statuses?per_page=100":
            return self.statuses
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
            with patch.object(controller, "source", return_value=True), patch.object(controller, "guest", return_value=result):
                controller.execute(REV)
            self.assertEqual(REV.result(), result)
        self.assertFalse(self.statuses, "offline VM must leave CI hosted")

    def test_failure_after_both_browser_lookups(self):
        self.assertIsNone(REV.result())
        self.assertIsNone(REV.result())
        self.statuses = [dict(STATUS, state="failure")]
        self.assertEqual(REV.result(), "failure")
        self.assertEqual(REV.result(inherited=True), "failure")
        self.activity["id"] += 1
        self.assertEqual(REV.result(inherited=True), "failure")
        self.activity["id"] -= 1
        self.statuses.insert(0, dict(STATUS, creator={"id": 3}))
        self.assertEqual(REV.result(), "failure")

    def test_push_during_run(self):
        def push(_):
            self.pr["head"]["sha"] = REV.base
            return "success"

        with patch.object(controller, "source", return_value=True), patch.object(controller, "guest", push):
            controller.execute(REV)
        self.assertFalse(self.statuses)


if __name__ == "__main__":
    unittest.main()
