"""Tests for the independent verification and exploratory diagnostics."""

import json
import tempfile
import unittest
from datetime import UTC, datetime, timedelta
from itertools import product
from pathlib import Path

import audit
import diagnostics
import progress
import review
from suite import ARMS, cases


class Evidence(unittest.TestCase):
    def test_other_host_requires_same_code_and_weights(self):
        first = {
            "environment": {"cpu": "CPU 1", "browser": "1", "bundle": "A"},
            "weights": {"model": "M"},
        }
        other = {
            "environment": {"cpu": "CPU 2", "browser": "2", "bundle": "A"},
            "weights": {"model": "M"},
        }
        with self.assertRaises(AssertionError):
            audit.environment_changes(first, other)
        self.assertEqual(
            audit.environment_changes(first, other, True), ["browser", "cpu"]
        )
        for change in (
            {"weights": {}},
            {"environment": {**other["environment"], "bundle": "X"}},
        ):
            with self.assertRaises(AssertionError):
                audit.environment_changes(first, {**other, **change}, True)

    def test_all_reference_behaviors(self):
        for g in cases():
            r = {
                "labels": [*g["inputs"], g["output"]],
                "initial": [1, 1],
                "initialResult": g["initial"],
                "first": [g["firstEdit"]["expected"]] * 2,
                "readings": g["expected"],
                "retained": g["expected"][-1],
                "singles": g["expectedSingles"],
            }
            self.assertTrue(audit.passes(g, r))
            for diff in (
                {"singles": [None, r["singles"][1]]},
                {"initial": [1, 0]},
                {"first": [r["first"][0], r["first"][1] + 1]},
                {"retained": r["retained"] - 0.002},
                {"labels": [g["inputs"][1], g["inputs"][1], g["output"]]},
                {"labels": [*g["inputs"], ""]},
                {"error": "no visible value"},
            ):
                self.assertFalse(audit.passes(g, {**r, **diff}))

    def test_group_eta_only_complete_rows(self):
        records = [{"event": "header", "mode": "qwen"}]
        now = datetime.now(UTC)
        for i in range(47):
            for event in ("begin", "trial"):
                records.append({"event": event, "utc": now.isoformat()})
                now += timedelta(seconds=1)
        with tempfile.TemporaryDirectory() as d:
            path = Path(d) / "progress"
            path.write_text(
                "".join(json.dumps(r) + "\n" for r in records) + '{"event":'
            )
            last = progress.checkpoints(path)
        self.assertEqual(len(last["groups"]), 9)
        self.assertEqual(last["groups"][-1]["recentMeanSeconds"], 9)
        self.assertEqual(last["received"], 47)

    def test_deduplication_blinding_and_controls(self):
        goals = cases()
        g = goals[0]
        labels = [*g["inputs"], g["output"]]
        rows = [
            {
                "id": g["id"],
                "arm": arm,
                "actionMs": ms,
                "row": {"labels": labels},
                "score": {"passed": True},
            }
            for arm, ms in zip(ARMS, [1000, 30000, 30001, 60000, 80000], strict=True)
        ]
        items = review.trials(rows, goals)
        self.assertEqual(len(items), 13)
        answers = []
        for seed in review.SEEDS:
            ballot, order = review.ballot(items, seed)
            self.assertEqual({tuple(q) for q in ballot}, {("key", "request", "labels")})
            answers.append(
                {
                    q["key"]: items[j][3] or "Y"
                    for q, j in zip(ballot, order, strict=True)
                }
            )
        data = review.tally(items, answers, rows)
        self.assertEqual(data["controlMatches"], [12, 12])
        self.assertEqual(data["expandedTrials"], 5)
        self.assertEqual(data["uniqueVisibleCases"], 1)
        self.assertEqual(
            [pair["bothAcceptBy30"] for pair in data["byArm"].values()], [1, 1, 0, 0, 0]
        )
        answers[0].pop("001")
        with self.assertRaises(AssertionError):
            review.tally(items, answers, rows)

    def test_cluster_flip(self):
        for gaps in ([0, 0, 0], [7, 1, 0, -2], [8, 8, 1, -1, 1], [1, 1, 1, 1, 1, 1]):
            n = 0
            for signs in product((-1, 1), repeat=len(gaps)):
                n += abs(sum(g * s for g, s in zip(gaps, signs, strict=True))) >= abs(
                    sum(gaps)
                )
            self.assertEqual(diagnostics.clusters(gaps), n / 2 ** len(gaps))

    def test_control_keys_do_not_collide(self):
        goals = cases()
        rows = [
            {
                "id": g["id"],
                "arm": ARMS[0],
                "actionMs": 10,
                "row": {"labels": [*g["inputs"], g["output"]]},
            }
            for g in goals
        ]
        batch = review.trials(rows, goals)
        self.assertEqual(len({(t, *names) for t, names, _, _ in batch}), len(rows) + 12)

    def test_cutoff_and_failure(self):
        row = {
            "id": "test",
            "actionMs": 30000,
            "doneMs": 29950,
            "firstMs": 150,
            "installMs": 0.1,
            "finish": "stop",
            "retokenized": 3,
            "checkedMs": 31000,
            "row": {},
            "score": {"passed": True, "stable": True, "initial": True, "numeric": True},
        }
        result = diagnostics.diagnostic(
            [row, {**row, "score": {**row["score"], "passed": False}}]
        )
        self.assertEqual(result["within"]["30"], 1)
        self.assertEqual(result["behaviorAllWithin30"], 2)
        self.assertEqual(result["by30WithPrefixRestore"], 0)


if __name__ == "__main__":
    unittest.main()
