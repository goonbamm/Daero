"""Short CPU-only parity and interruption tests on generated fixtures."""

import io
import json
import tempfile
import unittest
from contextlib import redirect_stdout
from pathlib import Path
from unittest.mock import patch

import resume_cpu as r
from evaluate import load_run
from test_train_scale import examples


class ResumeTests(unittest.TestCase):
    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.base = Path(tmp.name)
        self.train = self.base / "train.gz"
        self.valid = self.base / "valid.gz"
        examples(self.train, 64, 793)
        examples(self.valid, 9, 872)
        self.args = [
            "--size",
            "228k",
            "--train",
            str(self.train),
            "--valid",
            str(self.valid),
            "--rows",
            "23",
            "--steps",
            "13",
            "--batch-size",
            "4",
        ]

    def part(self, dest, *, source=None, stop=None, extra=()):
        args = self.args + ["--out", str(self.base / dest), "--every", "3"]
        if source:
            args += ["--resume", str(self.base / source)]
        if stop:
            args += ["--until-step", str(stop)]
        with redirect_stdout(io.StringIO()):
            return r.run(r.parse([*args, *extra]))

    def test_reference_and_two_resumes(self):
        args = r.s.parse(
            [*self.args, "--device", "cpu", "--out", str(self.base / "original")]
        )
        with redirect_stdout(io.StringIO()):
            expected = r.s.train(args)
        self.assertIsNone(self.part("a", stop=5))
        self.assertIsNone(self.part("b", source="a", stop=8))
        for part in ("a", "b"):
            self.assertFalse((self.base / part / "report.json").exists())
            self.assertFalse((self.base / part / "model.pt").exists())
        done = self.part("c", source="b")
        self.assertEqual(done["resumed_step"], 8)
        self.assertEqual(
            done["resume_sha256"],
            json.loads((self.base / "b/latest.json").read_bytes())["sha256"],
        )
        for key in (
            "seed",
            "steps",
            "files",
            "first_update",
            "rows_seen",
            "mean_loss",
            "validation",
        ):
            self.assertEqual(done[key], expected[key], key)
        a, _ = load_run(self.base / "original", True)
        b, _ = load_run(self.base / "c", True)
        self.assertEqual(a.parameters_count, 228428)
        r.torch.testing.assert_close(a.state_dict(), b.state_dict(), rtol=0, atol=0)

    def test_inactive_slot_and_interrupted_validation(self):
        original = r.atomic

        def interrupted(path, contents):
            if path.name == "latest.json" and contents["step"] == 6:
                raise InterruptedError()
            original(path, contents)

        with (
            patch.object(r, "atomic", interrupted),
            self.assertRaises(InterruptedError),
        ):
            self.part("before", stop=7)
        self.assertEqual(
            json.loads((self.base / "before/latest.json").read_bytes())["step"], 3
        )
        with (
            patch.object(r.s, "evaluate", side_effect=InterruptedError),
            self.assertRaises(InterruptedError),
        ):
            self.part("validated", source="before")
        self.assertFalse((self.base / "validated/report.json").exists())
        with patch.object(
            r.torch.optim.AdamW,
            "step",
            side_effect=AssertionError("No additional update"),
        ):
            done = self.part("recovered", source="validated")
        self.assertEqual(done["resumed_step"], 13)
        self.assertEqual(done["validation"]["rows"], 9)

    def test_refuse_overwrite_or_mismatch(self):
        self.part("before", stop=1)
        with self.assertRaises(FileExistsError):
            self.part("before")
        for args in (["--steps", "14"], ["--seed", "9"], ["--size", "2m"]):
            with self.assertRaisesRegex(ValueError, "Different data"):
                self.part("after", source="before", extra=args)
        examples(self.train, 64, 800)
        with self.assertRaisesRegex(ValueError, "Different data"):
            self.part("after", source="before")
        pointer = json.loads((self.base / "before/latest.json").read_bytes())
        damaged = self.base / "before" / pointer["file"]
        damaged.write_bytes(damaged.read_bytes()[:-1])
        with self.assertRaisesRegex(ValueError, "SHA-256"):
            self.part("after", source="before")
        self.assertFalse((self.base / "after").exists())


if __name__ == "__main__":
    unittest.main()
