"""Check the log prefix and completion status of the time-limited 10M run."""

import json
import math
import unittest

import study as s
import summarize

RUN = s.HERE / "10m"
BUDGET = 8610
PLAN = [1, *range(250, 4688, 250), 4688]


def check_progress(log):
    assert log and len(log) <= len(PLAN)
    prev = 0
    for i, row in enumerate(log):
        assert set(row) == {"step", "loss", "seconds", "rows_seen"}
        assert row["step"] == PLAN[i]
        assert row["rows_seen"] == min(300000, 64 * PLAN[i])
        assert 0 <= row["loss"] < math.inf
        assert prev < row["seconds"] <= BUDGET
        prev = row["seconds"]
    return log[-1]


class Attempt(unittest.TestCase):
    def test_log(self):
        path = RUN / "training.jsonl"
        record = s.read(RUN / "attempt.json")
        events = [json.loads(row) for row in path.read_bytes().splitlines()]
        report = RUN / "report.json"
        self.assertEqual(record["logSha256"], s.digest(path))
        self.assertEqual(record["timeoutSeconds"], BUDGET)
        self.assertEqual(record["plannedSteps"], 4688)
        self.assertEqual(record["lock"], s.verify_lock())
        complete = report.is_file()
        self.assertEqual(record["status"], "complete" if complete else "timeout")
        self.assertEqual(record["exitCode"], 0 if complete else 124)
        summary = s.read(s.HERE / "summary.json")
        times = s.read(s.HERE / "timing.json")
        self.assertEqual("10m" in summary["training"], complete)
        self.assertEqual("10m" in times["config"]["models"], complete)
        self.assertIsNone(summary["models"]["10m"])
        for name in ("float.json", "int8.json", "model.pt"):
            self.assertFalse((RUN / name).exists())
        for folder, expected in (
            ("logits", False),
            ("predictions", False),
            ("weights", complete),
        ):
            self.assertEqual((s.HERE / folder / "10m.json.gz").is_file(), expected)
        self.assertEqual((RUN / "packed.json").is_file(), complete)
        if complete:
            self.assertEqual(events.pop(), s.read(report))
            self.assertEqual(
                summarize.training("10m", s.HERE), summary["training"]["10m"]
            )
        self.assertEqual(check_progress(events), record["lastLoggedUpdate"])

    def test_partial(self):
        start = {"step": 1, "loss": 6.5, "seconds": 3, "rows_seen": 64}
        then = {"step": 250, "loss": 0.65, "seconds": 277, "rows_seen": 16000}
        self.assertEqual(check_progress([start, then]), then)
        for change in [
            {"step": 500},
            {"loss": math.nan},
            {"seconds": 2},
            {"rows_seen": 15999},
        ]:
            with self.assertRaises(AssertionError):
                check_progress([start, then | change])
        with self.assertRaises(AssertionError):
            check_progress([then])


if __name__ == "__main__":
    unittest.main()
