"""Offline validation of CUDA evidence and the cap on a comparison run."""

import json
import unittest

import gpu_evidence as g


class EvidenceTests(unittest.TestCase):
    def test_smoke(self):
        observed = []
        for i in (1, 2):
            report = json.loads((g.BASE / f"gpu/smoke-{i}.json").read_bytes())
            row = {**report, "validation": None}
            summary = g.clean_report(row, 1, "228k", 32)
            self.assertEqual(summary["first_update"], report["first_update"])
            observed.append(summary["first_update"])
            for diff in [
                {"device": "cpu"},
                {"steps": 0},
                {"parameters": 1},
                {"first_update": {**row["first_update"], "max_abs_delta": 0}},
                {"elapsed_seconds": float("inf")},
                {"mean_loss": float("nan")},
            ]:
                with self.assertRaises(AssertionError):
                    g.clean_report({**row, **diff}, 1, "228k", 32)
        self.assertEqual(*observed)

    def test_estimate(self):
        def pilot(seconds):
            return [
                {
                    "steps": 20,
                    "size": size,
                    "rows": count,
                    "train_seconds": seconds,
                    "elapsed_seconds": seconds + 5,
                }
                for size, count in g.ARMS
            ]

        short = g.forecast(pilot(2))
        self.assertTrue(short["within_estimate_gate"])
        self.assertEqual(short["maximum_combined_dual_gpu_seconds"], 170 * 60)
        self.assertFalse(g.forecast(pilot(3))["within_estimate_gate"])
        with self.assertRaises(AssertionError):
            g.forecast(pilot(1)[:-1])

    def test_archived_training(self):
        for name, steps in (("pilot", 20), ("full", 4688)):
            path = g.BASE / f"gpu/{name}.json"
            if not path.exists():
                continue
            report = json.loads(path.read_bytes())
            conditions = report["conditions"]
            for row, (size, count) in zip(conditions, g.ARMS, strict=True):
                result = g.clean_report(row, steps, size, count)
                self.assertEqual(result["validation"], row["validation"])
                self.assertEqual(row["source_sha256"][g.TRAINER], g.REFERENCE)
                with self.assertRaises(AssertionError):
                    g.clean_report({**row, "rows_seen": 1}, steps, size, count)
            if steps == 20:
                for key, value in g.forecast(conditions).items():
                    self.assertEqual(report[key], value)


if __name__ == "__main__":
    unittest.main()
