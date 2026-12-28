"""Offline checks. Run via python research/scale/test_train_scale.py."""

import gzip
import io
import json
import tempfile
import unittest
from contextlib import redirect_stdout
from pathlib import Path
from unittest.mock import patch

import train_scale as s
from train_scale import torch


def examples(path, n, seed):
    with gzip.open(path, "wt", encoding="utf-8") as f:
        for text, graph in s.base.stream(n, seed):
            f.write(json.dumps({"text": text, "graph": graph}) + "\n")


class ScaleTest(unittest.TestCase):
    def setUp(self):
        torch.set_num_threads(1)
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.root = Path(tmp.name)

    def test_baseline_matches_wiring(self):
        torch.manual_seed(403)
        expected = s.base.Wiring()
        torch.manual_seed(403)
        actual = s.Flow("228k")
        torch.testing.assert_close(
            actual.state_dict(), expected.state_dict(), rtol=0, atol=0
        )
        ids, table, _ = s.batch(list(s.base.stream(32, 772)), "cpu")
        for mode in (True, False):
            torch.manual_seed(917)
            x = expected.train(mode)(ids, table)
            torch.manual_seed(917)
            y = actual.train(mode)(ids, table)
            torch.testing.assert_close(x, y, rtol=0, atol=0)

    def test_smoke_and_no_overwrite(self):
        path = self.root / "smoke"
        args = s.parse(["--smoke", "--out", str(path)])
        with (
            patch.object(torch.cuda, "is_available", return_value=False),
            self.assertRaisesRegex(RuntimeError, "CUDA unavailable"),
        ):
            s.train(args)
        self.assertFalse(path.exists())
        args.device = "cpu"
        with redirect_stdout(io.StringIO()):
            report = s.train(args)
        self.assertEqual((report["steps"], report["rows_seen"]), (1, 32))
        self.assertGreater(report["first_update"]["max_abs_delta"], 0)
        self.assertFalse((path / "model.pt").exists())
        with self.assertRaises(FileExistsError):
            s.train(args)
        self.assertEqual(json.loads((path / "report.json").read_text()), report)

    def test_profiles(self):
        train, valid = self.root / "train.gz", self.root / "valid.gz"
        examples(train, 64, 793)
        examples(valid, 9, 872)
        for profile, (_, _, n) in s.PROFILES.items():
            with self.subTest(size=profile):
                output = self.root / profile
                args = s.parse(
                    [
                        "--out",
                        str(output),
                        "--train",
                        str(train),
                        "--valid",
                        str(valid),
                        "--device",
                        "cpu",
                        "--rows",
                        "32",
                        "--steps",
                        "3",
                        "--batch-size",
                        "16",
                        "--size",
                        profile,
                    ]
                )
                with redirect_stdout(io.StringIO()):
                    r = s.train(args)
                self.assertEqual((r["parameters"], r["rows_seen"]), (n, 48))
                self.assertEqual(r["validation"]["rows"], 9)
                self.assertEqual(json.loads((output / "report.json").read_text()), r)
                ckpt = output / "model.pt"
                self.assertEqual(r["checkpoint_sha256"], s.sha256(ckpt))
                loaded = torch.load(ckpt, map_location="cpu", weights_only=True)
                model = s.Flow(profile)
                model.load_state_dict(loaded["state_dict"], strict=True)
                self.assertEqual(loaded["steps"], 3)
                self.assertEqual(loaded["files"], r["files"])

    def test_incomplete_last_batch(self):
        path = self.root / "short.gz"
        examples(path, 10, 917)
        args = s.parse(
            [
                "--out",
                str(self.root / "out"),
                "--rows",
                "11",
                "--train",
                str(path),
                "--valid",
                str(self.root / "val.gz"),
                "--steps",
                "1",
            ]
        )
        with self.assertRaisesRegex(ValueError, "found only 10"):
            next(s.training_batches(args, set()))

    def test_split_guards(self):
        text, graph = next(s.base.stream(1, 772))
        blocked = {s.fingerprint("초과 15점!")}
        with self.assertRaisesRegex(ValueError, "overlap"):
            list(
                s.batches(iter([("초과 30점", graph)]), 8, train=True, excluded=blocked)
            )
        graph[0]["op"] = "lo"
        graph[1]["op"] = "mean"
        with self.assertRaisesRegex(ValueError, "Forbidden"):
            list(s.batches(iter([(text, graph)]), 8, train=True))


if __name__ == "__main__":
    unittest.main()
