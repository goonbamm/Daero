"""Controls for the retrospective assignment of one primary issue per row."""

import unittest

from cases import DECLINES, label

GOAL = {"id": "X", "unit": "온도", "op": "max", "scope": "all"}


def entry(
    *,
    outcome="intent",
    unit="온도",
    metric="max",
    scope="all",
    action="insert",
    first="input",
    extra=False,
):
    nodes = [{"op": first}] + [{"op": "none"} for _ in range(14)] + [{"op": action}]
    if extra:
        nodes[2] = {"op": "key"}
    trace = {"id": "X", "action": action, "step": "emitted"}
    item = {
        "id": "X",
        "prediction": {"nodes": nodes},
        "got": [unit, metric, scope],
        "result": outcome,
    }
    return label(item, trace, GOAL)


class DiagnosisTests(unittest.TestCase):
    def test_precedence(self):
        self.assertEqual(entry(first="key", unit="금액"), "첫 칸")
        self.assertEqual(entry(unit="시간", metric="min"), "항목")
        self.assertEqual(entry(metric=None, scope=None), "집계")
        self.assertEqual(entry(metric="mean", scope="group"), "집계")
        self.assertEqual(entry(scope="group", extra=True), "범위")
        self.assertEqual(entry(extra=True), "행동")
        self.assertEqual(entry(action="toggle"), "행동")

    def test_consistency(self):
        self.assertEqual(entry(outcome="pass"), "통과")
        self.assertEqual(entry(outcome="execution"), "동작")
        with self.assertRaises(AssertionError):
            entry(outcome="pass", unit="거리")
        with self.assertRaises(AssertionError):
            entry(outcome="intent")

    def test_declines(self):
        drop = {"id": "X", "result": "declined", "prediction": None}
        for k, v in DECLINES.items():
            self.assertEqual(label(drop, {"id": "X", "step": k}, GOAL), v)
        with self.assertRaises(AssertionError):
            label(drop, {"id": "Y", "step": "reject"}, GOAL)


if __name__ == "__main__":
    unittest.main()
