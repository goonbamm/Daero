"""Offline checks for Kaggle staging. No Kaggle login or GPU required."""

import ast
import contextlib
import gzip
import io
import json
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch

import pack


class StagingTest(unittest.TestCase):
    def setUp(self):
        folder = tempfile.TemporaryDirectory()
        self.addCleanup(folder.cleanup)
        self.root = Path(folder.name)

    def stage(self, out, *args):
        argv = ["pack.py", str(out), "--owner", "example", *args]
        with patch("sys.argv", argv), contextlib.redirect_stdout(io.StringIO()):
            pack.main()

    def script(self, out):
        meta = json.loads((out / "kernel-metadata.json").read_bytes())
        self.assertTrue(meta["is_private"] and meta["enable_gpu"])
        self.assertFalse(meta["enable_internet"] or meta["enable_tpu"])
        self.assertEqual(
            {p.name for p in out.iterdir()}, {"run.py", "kernel-metadata.json"}
        )
        call = ast.parse((out / "run.py").read_bytes()).body[-1].value
        spec, source = map(ast.literal_eval, call.args)
        self.assertEqual(set(source), set(pack.SOURCES))
        for name in source:
            self.assertEqual(source[name].encode(), (pack.ROOT / name).read_bytes())
        return meta, spec, source

    def test_smoke(self):
        out = self.root / "kernel"
        self.stage(out)
        meta, spec, source = self.script(out)
        self.assertEqual(meta["dataset_sources"], [])
        self.assertEqual(spec["args"], ["--smoke"])
        with self.assertRaises(FileExistsError):
            self.stage(out)
        source[pack.TRAINER] += "\n"
        with self.assertRaisesRegex(ValueError, "Unexpected source bytes"):
            pack.run_bundle(spec, source, self.root)

    def test_training(self):
        data = self.root / "example"
        data.mkdir()
        (data / "ignore.txt").write_text("do not stage")
        files = {}
        for name, rows in pack.SPLITS.items():
            (data / name).write_bytes(gzip.compress(name.encode()))
            files[name] = {"sha256": pack.digest(data / name), "rows": rows}
        (data / "manifest.json").write_text(json.dumps({"files": files}))
        common = ("--data", str(data), "--dataset", "test-data")
        target = self.root / "input" / "datasets" / "example" / "test-data"
        target.parent.mkdir(parents=True)
        self.stage(target, *common, "--prepare-dataset")
        self.assertEqual(
            {p.name for p in target.iterdir()},
            {*pack.SPLITS, "manifest.json", "dataset-metadata.json"},
        )
        self.assertTrue(
            json.loads((target / "dataset-metadata.json").read_bytes())["isPrivate"]
        )
        out = self.root / "train"
        self.stage(out, *common, "--size", "2m", "--steps", "4688")
        meta, spec, source = self.script(out)
        self.assertEqual(meta["dataset_sources"], ["example/test-data"])
        self.assertIn("300000", spec["args"])
        comparison = self.root / "group"
        self.stage(comparison, *common, "--size", "comparison", "--steps", "4688")
        _, group, _ = self.script(comparison)
        bundle = pack.run_bundle
        with patch("pack.run_bundle") as child:
            bundle(group, source, self.root)
            self.assertEqual(
                [c.args[0]["label"] for c in child.call_args_list],
                ["228k-32768", "228k-300000", "2m-300000", "10m-300000"],
            )
            for call in child.call_args_list:
                cfg = call.args[0]
                self.assertFalse(cfg["comparison"])
                self.assertEqual(
                    "-".join([cfg["args"][1], cfg["args"][3]]), cfg["label"]
                )
        for name in pack.SPLITS:
            (target / name).rename(target / (name + ".bak"))
            (target / name[:-3]).write_text(name)
        with (
            patch("subprocess.run", side_effect=RuntimeError("validated")) as runner,
            self.assertRaisesRegex(RuntimeError, "validated"),
        ):
            pack.run_bundle(spec, source, self.root)
        self.assertIn(str(target / "train.jsonl"), runner.call_args.args[0])
        (target / "train.jsonl").write_text("different bytes")
        with self.assertRaisesRegex(ValueError, "Unexpected Kaggle dataset bytes"):
            pack.run_bundle(spec, source, self.root)
        (target / "train.jsonl.gz").write_text("changed local gzip")
        with self.assertRaisesRegex(ValueError, "SHA-256"):
            pack.data_pins(target)


if __name__ == "__main__":
    unittest.main()
