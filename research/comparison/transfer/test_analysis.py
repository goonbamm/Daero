"""Budget boundary, interrupted logs, and the three-input answer key."""

import unittest
from copy import deepcopy

from analyze import checked_score, compare_speed, completed


class AuditTest(unittest.TestCase):
    def test_inclusive_twenty_percent(self):
        rows = {}
        for i in range(24):
            rows[i, "genlet"] = {"doneMs": 20000}
            rows[i, "compact"] = {"doneMs": 16000}
        self.assertEqual(compare_speed(rows, range(24)), (0.2, True))
        for i in range(12):
            rows[i, "compact"] = {"doneMs": 16000.001}
        self.assertFalse(compare_speed(rows, range(24))[1])
        self.assertEqual(compare_speed(rows, []), (None, False))

    def test_interrupted(self):
        schedule = [("D02", "genlet"), ("D02", "compact")]
        log = [{"event": "header"}]
        for gid, arm in schedule:
            for event in ("begin", "trial"):
                log.append({"event": event, "id": gid, "arm": arm})
        original, interrupted, closed = completed(log[:-1], schedule)
        self.assertEqual(list(original), schedule[:1])
        self.assertEqual(interrupted, schedule[-1])
        self.assertFalse(closed)
        error = log[:-1] + [
            {
                "event": "end",
                "trials": 1,
                "planned": 2,
                "failure": "TimeoutError",
                "complete": False,
            }
        ]
        self.assertEqual(completed(error, schedule), (original, interrupted, True))
        with self.assertRaises(AssertionError):
            completed(log[:1] + log[3:], schedule)
        with self.assertRaises(AssertionError):
            completed(
                log + [{"event": "end", "trials": 1, "planned": 2, "complete": False}],
                schedule,
            )

    def test_third_field(self):
        g = {
            "roles": ["첫|first", "둘|second", r"3\s*번째|셋"],
            "out": "합계|합",
            "initial": 3,
            "firstEdit": {"expected": 11},
            "expected": [15, 24, 19, 29],
            "expectedSingles": [23, 20, 19],
        }
        ok = {
            "score": dict.fromkeys(
                ["passed", "semantic", "initial", "stable", "numeric"], True
            ),
            "row": {
                "labels": ["FIRST", "둘째", "3 번째", "합계"],
                "initial": [1, 1, 1],
                "initialResult": 3,
                "first": [11, 11],
                "readings": g["expected"],
                "retained": 29,
                "singles": g["expectedSingles"],
            },
        }
        ok["score"]["reason"] = "pass"
        checked_score(g, ok)
        for field in ("initial", "labels", "singles"):
            corrupt = deepcopy(ok)
            corrupt["row"][field][2] = "없는이름" if field == "labels" else -1
            with self.assertRaises(AssertionError):
                checked_score(g, corrupt)


if __name__ == "__main__":
    unittest.main()
