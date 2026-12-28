"""Exercise the new order and admission policy without running inference."""

import json
import math
import unittest
from datetime import datetime
from itertools import combinations

from plan import DESIGNS, ROOT, GroupBudget, check, paired_order


class Orders(unittest.TestCase):
    def test_pairs_positions_and_neighbors(self):
        for study, (folder, field, arms) in DESIGNS.items():
            tasks = json.loads((ROOT / folder / "goals.json").read_bytes())
            # Preserve only author ID and grouping. Never pass requests or
            # recorded results to the order generator.
            bare = [{"id": row["id"], field: row[field]} for row in reversed(tasks)]
            for seed in (0, 1, 73, 776):
                plan = paired_order(bare, study, seed)
                self.assertEqual(plan, paired_order(tasks, study, seed))
                summary = check(plan, tasks, study)
                ends = summary["adjacentRange"]
                bounds = [v for row in summary["positions"].values() for v in row]
                self.assertEqual(ends, [9, 10] if study == "two" else [6, 6])
                self.assertEqual(
                    (min(bounds), max(bounds)), (8, 10) if study == "two" else (6, 6)
                )
                for i in range(2, len(tasks) + 1, 2):
                    for a, b in combinations(arms, 2):
                        self.assertEqual(
                            sum(
                                r["order"].index(a) < r["order"].index(b)
                                for r in plan[:i]
                            ),
                            i // 2,
                        )
            with self.assertRaises(ValueError):
                paired_order(bare[:-1], study, 73)
            with self.assertRaises(ValueError):
                check(plan[:-1] + [plan[0]], tasks, study)
            plan[0]["order"].reverse()
            with self.assertRaises(ValueError):
                check(plan, tasks, study)


class Budget(unittest.TestCase):
    def test_groups(self):
        timer = GroupBudget()
        self.assertFalse(timer.begin(0, 249))
        self.assertTrue(timer.begin(0, 250))
        with self.assertRaises(ValueError):
            timer.begin(1, 250)
        timer.end(110, complete=False)
        self.assertEqual(timer.required(), 250)
        for i in range(1, 10):
            self.assertTrue(timer.begin(i * 100, 2000))
            timer.end(i * 100 + i, complete=True)
        self.assertEqual(timer.required(), 15.5)
        self.assertFalse(timer.begin(1985, 2000))
        with self.assertRaises(ValueError):
            timer.begin(math.nan, 2000)

    def test_archived_starts(self):
        path = ROOT.parent / "results/comparison/six"
        rows = [json.loads(s) for s in (path / "qwen.jsonl").read_bytes().splitlines()]
        groups = json.loads((path / "progress.json").read_bytes())["groups"]
        start = datetime.fromisoformat(rows[0]["utc"])
        deadline = (datetime.fromisoformat(rows[0]["until"]) - start).total_seconds()
        budget = GroupBudget()
        margins = []
        for i, g in enumerate(groups):
            first, last = rows[1 + 10 * i], rows[10 * (i + 1)]
            self.assertEqual((first["event"], last["event"]), ("begin", "trial"))
            self.assertEqual(first["id"], last["id"])
            t = (datetime.fromisoformat(first["utc"]) - start).total_seconds()
            end = (datetime.fromisoformat(last["utc"]) - start).total_seconds()
            margins.append(deadline - t - budget.required())
            self.assertTrue(budget.begin(t, deadline))
            budget.end(end, complete=True)
            self.assertAlmostEqual(
                budget.required(), g["recentMeanSeconds"] + 10, delta=0.00051
            )
        self.assertEqual(len(margins), 48)
        self.assertAlmostEqual(min(margins), 8675.987, places=3)


if __name__ == "__main__":
    unittest.main()
