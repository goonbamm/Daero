"""Controls for the saved-program and text overlap audit."""

import copy
import unittest
from fractions import Fraction

import inspect_cases as audit
import summarize


class Overlap(unittest.TestCase):
    def test_compact_and_repeated_substrings(self):
        self.assertEqual(audit.compact(" A 12.03분 / 14 번. "), "a#분#번")
        self.assertEqual(audit.compact("가 나"), "가나")
        self.assertEqual(audit.grams("가가가가"), {"가가가"})
        self.assertEqual(audit.grams("AB"), set())

    def test_first_tie_and_union(self):
        samples = ["가나다라마", "다라마바", "가나다라마", "가나다라", "가나다라마바사"]
        goals = {"A": {"text": "가나다라마"}, "B": {"text": "나다라마바"}}
        result = audit.lexical(goals, samples)
        self.assertEqual(result["A"], (3, 3, 1))
        self.assertEqual(result["B"], (2, 3, 2))

    def test_direct_search(self):
        samples = ["AB", "AAAA", "ABAABC", "ABBBA", "ABBA", "ABAB", "AAAB"]
        goals = {x: {"text": x} for x in ("AABBBAA", "BBAB", "AAABAB", "AABCAA")}
        found = audit.lexical(goals, samples)
        for tag, (inter, union, index) in found.items():
            ref = audit.grams(tag)
            sims = [
                Fraction(len(ref & audit.grams(x)), len(ref | audit.grams(x)))
                for x in samples
            ]
            self.assertEqual(Fraction(inter, union), max(sims))
            self.assertEqual(index, 1 + sims.index(max(sims)))

    def test_partial_is_not_absent(self):
        self.assertEqual(summarize.classify([0, 0, 0, 59, 0]), "일부 기준만 일치")
        self.assertEqual(summarize.classify([0] * 5), "다섯 기준 모두 불일치")
        self.assertEqual(summarize.classify([1] * 5), "다섯 기준 모두 일치")

    def test_comparison_failure(self):
        row = {k + "Matches": 0 for k in audit.AXES}
        row.update(minimalNovel=True, novel=True)
        self.assertEqual(audit.axes(row), [0] * 5)
        with self.assertRaises(AssertionError):
            audit.axes(row | {"vmLogicMatches": 1})
        with self.assertRaises(AssertionError):
            audit.axes(row | {"minimalMatches": 1})
        with self.assertRaises(AssertionError):
            audit.axes(row | {"logicMatches": None})

    def test_actual_app_must_agree_with_reference(self):
        original = audit.s.read(audit.ARCHIVE)
        for change in ("type", "matches", "missing"):
            data = copy.deepcopy(original)
            apps = next(r["passes"] for r in data["cases"].values() if r["passes"])
            key = next(iter(apps))
            if change == "type":
                apps[key]["type"] = "unrelated"
            elif change == "matches":
                apps[key]["matches"][-1] += 1
            else:
                del apps[key]
            with self.assertRaises(AssertionError):
                summarize.matches_checked(data)


if __name__ == "__main__":
    unittest.main()
