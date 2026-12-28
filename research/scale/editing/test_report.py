"""Adversarial checks on the independent calculation, without a predictor."""

import unittest
from fractions import Fraction

from report import matches, reference, sequence


def snapshots(**kwargs):
    g = {
        "scope": "group",
        "threshold": 9,
        "condition": "ge",
        "metrics": ["mean", "count"],
    }
    g.update(kwargs)
    return list(reference(g, sequence(g)))


class Editing(unittest.TestCase):
    def test_boundaries(self):
        self.assertEqual(snapshots()[0], (1, {"봄": [9, 1]}))
        self.assertEqual(snapshots(condition="gt")[0], (1, {}))
        self.assertEqual(snapshots(condition="gt", scope="all")[0], (1, {None: [0, 0]}))
        self.assertEqual(
            snapshots(condition=None, threshold=None)[0], (1, {"봄": [0, 1]})
        )

    def test_transitions(self):
        rows = snapshots()
        self.assertEqual(
            [n for n, _ in rows], [1, 2, 3, 4, 5, 6, 7, 8, 7, 6, 7, 8, 0, 1]
        )
        self.assertEqual(rows[7][1]["봄날"], [11, 3])
        self.assertEqual(rows[7][1]["봄"], [Fraction(19, 2), 2])
        self.assertEqual(rows[7][1]["별"], [12, 1])
        self.assertNotIn("별", rows[8][1])
        self.assertEqual(rows[8], rows[10])
        self.assertEqual(rows[7], rows[11])
        self.assertEqual(rows[12:], [(0, {}), (1, {"처음": [16, 1]})])

    def test_detect_incorrect_results(self):
        valid = {"size": 2, "values": [["봄", 9, 1], ["봄날", 11, 1]]}
        n, expected = snapshots()[1]
        self.assertTrue(matches(valid, n, expected))
        self.assertFalse(matches(valid, n - 1, expected))
        a, b = valid["values"]
        for cells in (
            [a, b, b],
            [a],
            [b, b],
            [a, ["봄날", 11.01, 1]],
            [a, ["봄날", 11, True]],
            [a, ["봄날", 11]],
        ):
            self.assertFalse(matches({"size": n, "values": cells}, n, expected))


if __name__ == "__main__":
    unittest.main()
