"""Negative controls on archived evidence. No inference or browser required."""

import copy
import tempfile
import unittest
from pathlib import Path

import audit
from audit import s


class Audit(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.goals, cls.data, _ = audit.report.attempts()
        cls.observed = [
            r for r in s.read(audit.OBS)["observations"] if r["study"] == "local"
        ]

    def item(self, tag):
        return copy.deepcopy(
            next(r for r in self.observed if r["model"] == "aligned" and r["id"] == tag)
        )

    def test_boundary(self):
        app = self.item("M23")
        audit.check_one(self.goals["M23"], app)
        app["cutoff"] -= 1
        with self.assertRaises(AssertionError):
            audit.check_one(self.goals["M23"], app)

    def test_decimal(self):
        app = self.item("L07")
        audit.check_one(self.goals["L07"], app)
        average = next(row for row in app["snapshots"][1] if row[0] == "평균")
        self.assertEqual(average[1], 57.66666667)
        average[1] = 57.66666666
        with self.assertRaises(AssertionError):
            audit.check_one(self.goals["L07"], app)

    def test_duplicate(self):
        app = self.item("M23")
        app["snapshots"][-1]["body"] *= 2
        with self.assertRaises(AssertionError):
            audit.check_one(self.goals["M23"], app)

    def test_missing(self):
        with self.assertRaises(AssertionError):
            audit.check_browser(self.observed[:-1], self.goals, self.data)

    def test_graph(self):
        changed = copy.deepcopy(self.data)
        changed["aligned"]["M23"]["prediction"]["nodes"][8]["op"] = "gt"
        with self.assertRaises(AssertionError):
            audit.check_browser(self.observed, self.goals, changed)

    def test_attempts(self):
        lines = audit.report.TRIALS.read_bytes().splitlines()
        lines[1], lines[2] = lines[2], lines[1]
        with tempfile.TemporaryDirectory() as folder:
            path = Path(folder) / "trial.jsonl"
            path.write_bytes(b"\n".join(lines))
            with self.assertRaises(AssertionError):
                audit.report.attempts(path)

    def test_optimistic_time(self):
        sample = s.read(audit.DEMO)["trials"][0]
        sample["firstResultMs"] = sample["readyMs"] - 1
        with self.assertRaises(AssertionError):
            audit.interaction([sample])


if __name__ == "__main__":
    unittest.main()
