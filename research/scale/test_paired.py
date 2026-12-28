"""Offline tests for the development replay comparison."""

import copy
import json
import unittest

import paired


def baseline():
    report = json.loads((paired.FLOW / "tuned.json").read_bytes())["tuned"]
    report.update(
        contrast_texts=[c["text"] for c in paired.CONTRAST],
        split="public development",
        denominators=paired.DENOMINATORS.copy(),
        weights="int8-dequantized",
        logits_sha256="fixture",
        model={"size": "228k"},
    )
    return report


class PairedTest(unittest.TestCase):
    def test_comparisons(self):
        a = baseline()
        b = copy.deepcopy(a)
        b["rows"][0].update(semantic=True, replay=True)
        b["summary"]["semantic"] += 1
        b["summary"]["replay"] += 1
        j = next(
            i for i in range(0, 8, 2) if all(p["pass"] for p in b["pairs"][i : i + 2])
        )
        b["pairs"][j]["pass"] = False
        b["summary"]["contrast"] -= 1
        b["summary"]["paired"] -= 1
        r = paired.compare({"baseline": a, "small": b, "large": a})
        self.assertEqual(len(r["comparisons"]), 3)
        ab, aa, ba = r["comparisons"]
        self.assertEqual(ab["replay"]["fixed"], ["reading-01"])
        self.assertEqual(ba["replay"]["broken"], ["reading-01"])
        self.assertEqual(ab["contrast"]["losses"], 1)
        self.assertEqual(ab["paired"]["broken"], [b["pairs"][j]["pair"]])
        self.assertEqual(aa["replay"]["both_pass"], 12)
        self.assertEqual(aa["replay"]["both_fail"], 20)
        self.assertEqual(aa["replay"]["mcnemar_exact_p"], 1)
        self.assertEqual(len(r["prompts"]), 40)

    def test_legacy(self):
        a = baseline()
        del a["contrast_texts"]
        with self.assertRaises(ValueError):
            paired.checked(a)
        a["model"]["published_sha256"] = a["hash"]
        paired.checked(a)
        a["pairs"][0]["actual"] = []
        with self.assertRaises(ValueError):
            paired.checked(a)

    def test_exact(self):
        r = paired.changes([False] * 6 + [True], [True] * 6 + [False], range(7))
        self.assertEqual((r["wins"], r["losses"]), (6, 1))
        self.assertAlmostEqual(r["mcnemar_exact_p"], 0.125)

    def test_guards(self):
        for mutate in (
            lambda x: x["rows"].reverse(),
            lambda x: x["rows"][0].update(expected=[]),
            lambda x: x["contrast_texts"].reverse(),
            lambda x: x["pairs"].reverse(),
            lambda x: x["pairs"][0].update({"pass": 1}),
            lambda x: x["summary"].update(replay=0),
            lambda x: x["denominators"].update(replay=0),
            lambda x: x["rows"].pop(),
        ):
            with self.assertRaises(ValueError):
                report = baseline()
                mutate(report)
                paired.checked(report)


if __name__ == "__main__":
    unittest.main()
