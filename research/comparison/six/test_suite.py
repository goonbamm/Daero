"""No browser, GPU or generator is needed for these tests."""

import ast
import unittest
from collections import Counter
from fractions import Fraction

from run import assignments
from stats import analyze, correct, distribution, exact_p, holm
from suite import ARMS, SMALL, calculate, cases, check, rotate


def trial(ms, success=True):
    return {
        "row": {},
        "actionMs": ms,
        "score": {
            "passed": success,
            "byLabel": success,
            "numeric": success,
            "reason": "pass" if success else "inputs",
        },
    }


class ComparisonTest(unittest.TestCase):
    def test_formula(self):
        self.assertEqual(
            calculate(ast.parse("(a+b)/3", mode="eval").body, 3, 5), Fraction(8, 3)
        )
        with self.assertRaises(ValueError):
            calculate(ast.parse("round(a/b)", mode="eval").body, 1, 2)
        with self.assertRaises(AssertionError):
            check({**cases()[0], "expectedSingles": [888, 999]})

    def test_design(self):
        goals = cases()
        self.assertEqual(len({g["family"] for g in goals}), 20)
        for offset in range(0, 48, 6):
            block = goals[offset : offset + 6]
            self.assertEqual(len({g["category"] for g in block}), 6)
            self.assertEqual(sum(g["id"][0] == "A" for g in block), 3)
        for arms in (ARMS, SMALL):
            self.assertEqual(rotate(len(arms) * 3 + 1, arms), rotate(1, arms))
            self.assertEqual(len(set(assignments(goals, arms))), 48 * len(arms))
            for pos in range(len(arms)):
                counts = Counter(rotate(i, arms)[pos] for i in range(48))
                self.assertLessEqual(max(counts.values()) - min(counts.values()), 1)
                self.assertEqual(set(counts), set(arms))

    def test_deadlines(self):
        self.assertTrue(correct(trial(30000), 30))
        self.assertFalse(correct(trial(30000.01), 30))
        self.assertFalse(correct(trial(3, False), 30))
        self.assertTrue(correct(trial(90000)))
        self.assertEqual(
            distribution([1, 2, 3, 4, None]), {"n": 4, "p50": 2.5, "p95": 4}
        )
        self.assertIsNone(distribution([])["p95"])

    def test_exact(self):
        self.assertEqual(exact_p(0, 0), 1)
        self.assertEqual(exact_p(6, 0), 0.03125)
        self.assertEqual(exact_p(2, 7), exact_p(7, 2))
        self.assertEqual(
            holm({"a": 0.02, "b": 0.01, "c": 0.03}), {"a": 0.04, "b": 0.03, "c": 0.04}
        )

    def test_no_victory_by_fast_failures(self):
        goals = cases()
        rows = {
            (g["id"], a): trial(2000, False) if a == "genlet" else trial(40000)
            for g in goals
            for a in ARMS
        }
        outcome = analyze(goals, ARMS, rows)
        self.assertFalse(outcome["decision"]["practicalAll"])
        for i, g in enumerate(goals):
            rows[g["id"], "genlet"] = trial(12000, i < 47)
        outcome = analyze(goals, ARMS, rows)
        self.assertFalse(outcome["decision"]["practicalAll"])
        self.assertEqual(outcome["pairs"]["openui"]["within30"]["gap"], 47)
        self.assertEqual(outcome["pairs"]["openui"]["final"]["gap"], -1)
        rows[goals[-1]["id"], "genlet"] = trial(50000)
        self.assertTrue(analyze(goals, ARMS, rows)["decision"]["supportedAll"])
        self.assertFalse(analyze(goals[:-1], ARMS, rows)["decision"]["supportedAll"])


if __name__ == "__main__":
    unittest.main()
