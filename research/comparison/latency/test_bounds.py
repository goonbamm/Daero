"""Check the intervals by independently enumerating all missing-time corners."""

import math
import unittest
from itertools import product
from statistics import median

from tables import D, O, Receipt, before, coverage, load, pairs, receipt


class TestTimingBounds(unittest.TestCase):
    def test_invalid_and_incomplete_evidence(self):
        event = {
            "arm": O,
            "firstMs": 1,
            "doneMs": 3,
            "checkedMs": 7,
            "finish": "stop",
            "actionMs": 5,
            "score": {"reason": "pass", "passed": True},
        }
        for change in (
            {"actionMs": 2},
            {"actionMs": None},
            {"actionMs": 10},
            {"finish": "timeout"},
            {"doneMs": math.nan},
        ):
            with self.assertRaises(AssertionError):
                receipt(event | change, 3, False)
        failed = event | {"score": {"reason": "labels", "passed": False}}
        # An early number confirmed on screen followed by a later failure.
        self.assertEqual(receipt(failed, 3, False).lower(), math.inf)
        with self.assertRaises(AssertionError):
            receipt(failed, 3, True)

    def test_strict_comparison(self):
        row = {D: Receipt(3, 2, 3, False), O: Receipt(5, 3, math.inf, True)}
        self.assertEqual(before({1: row}, D, O), (0, 0))
        self.assertEqual(before({1: row}, O, D), (0, 0))
        self.assertEqual(coverage({1: row}, O, 1), (3, math.inf))
        self.assertEqual(pairs({1: row}), [(0, 0), (1, math.inf)])

    def test_all_corners(self):
        for folder, name, size in (("six", "qwen", 48), ("transfer", "three", 24)):
            rows, _ = load(folder, name, size)
            missing = [i for i, r in rows.items() if r[O].admitted_later]
            # Use a finite time well after every measurement. All reported
            # medians and both requested coverage levels are finite.
            big = 1e9
            samples = []
            for corner in product((False, True), repeat=len(missing)):
                times = {i: r[O].edit for i, r in rows.items()}
                for i, late in zip(missing, corner, strict=True):
                    times[i] = big if late else rows[i][O].done
                gaps = [
                    times[i] - r[D].edit
                    for i, r in rows.items()
                    if math.isfinite(times[i]) and math.isfinite(r[D].edit)
                ]
                hits = sum(times[i] < r[D].done for i, r in rows.items())
                ordered = sorted(times.values())
                samples.append(
                    (
                        sum(x > 0 for x in gaps),
                        median(gaps),
                        hits,
                        ordered[size // 2 - 1],
                        ordered[3 * size // 4 - 1],
                    )
                )
            expected = [(min(v), max(v)) for v in zip(*samples, strict=True)]
            self.assertEqual([*zip(*pairs(rows), strict=True)], expected[:2])
            self.assertEqual(before(rows, O, D), expected[2])
            self.assertEqual(coverage(rows, O, size // 2), expected[3])
            self.assertEqual(coverage(rows, O, 3 * size // 4), expected[4])


if __name__ == "__main__":
    unittest.main()
