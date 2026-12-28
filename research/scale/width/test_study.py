"""Offline invariants for the new recording probes and archived baselines."""

import copy
import unittest

import study
import summarize


class StudyTests(unittest.TestCase):
    def test_balanced(self):
        tasks = study.read(study.TASKS)
        self.assertEqual(study.ordered(tasks[::-1]), tasks)
        for k in ("text", "scope", "id", "unit", "op"):
            altered = copy.deepcopy(tasks)
            altered[0][k] = tasks[-1][k]
            with self.assertRaises((KeyError, AssertionError)):
                study.ordered(altered)

    def test_both_points_change(self):
        for g in study.read(study.TASKS):
            x, y = summarize.expected(g)
            if g["scope"] == "all":
                self.assertNotEqual(x, y)
            else:
                for (k, a), (h, b) in zip(x, y, strict=True):
                    self.assertEqual(h, k)
                    self.assertNotEqual(a, b)

    def test_training_ids(self):
        base = summarize.training("228k", study.HERE)
        self.assertEqual(base["parameters"], 228428)
        self.assertEqual(base["structuralExact"], 3915)
        baseline = study.read(study.SCALE / "cpu/228k-300000-403/report.json")
        with self.assertRaises(AssertionError):
            study.audit_report("2m", baseline)
        for name in ("228k", "published", "natural403"):
            self.assertEqual(len(summarize.weights(name, None, None)), 64)

    def test_records(self):
        a = [
            {"id": "E01", "result": "pass"},
            {"id": "E02", "result": "execution"},
            {"id": "F05", "result": "intent"},
        ]
        b = [{**a[0], "result": "declined"}, {**a[1], "result": "pass"}, a[2]]
        self.assertEqual(
            summarize.paired(a, b),
            {"gained": ["E02"], "lost": ["E01"], "both": [], "neither": 1},
        )


if __name__ == "__main__":
    unittest.main()
