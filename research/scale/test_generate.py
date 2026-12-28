"""The small deterministic pilot covers all six actions and both partitions."""

import gzip
import json
import tempfile
import unittest
from collections import Counter
from pathlib import Path

import generate as gen


class CorpusTest(unittest.TestCase):
    def test_pilot(self):
        with tempfile.TemporaryDirectory() as tmp:
            path = Path(tmp) / "a"
            meta = gen.generate(path, 1000, 128)
            self.assertEqual(meta, gen.generate(path.parent / "b", 1000, 128))
            with self.assertRaises(FileExistsError):
                gen.generate(path, 1000, 128)
            seen = gen.reserved()
            for split, size in (("train", 1000), ("valid", 128)):
                name = split + ".jsonl.gz"
                counts = Counter()
                with gzip.open(path / name, "rt") as f:
                    for line in f:
                        row = json.loads(line)
                        words = gen.flow.tokens(row["text"])
                        graph = row["graph"]
                        gen.check(graph, words)
                        self.assertTrue(gen.flow.allowed(graph))
                        self.assertEqual(
                            gen.held(gen.signature(graph)), split == "valid"
                        )
                        key = gen.norm(words)
                        self.assertNotIn(key, seen)
                        seen.add(key)
                        counts[graph[15]["op"]] += 1
                self.assertEqual(sum(counts.values()), size)
                self.assertEqual(counts, meta["files"][name]["actions"])
                if split == "train":
                    self.assertEqual(len(counts), 6)

    def test_number_and_permutation(self):
        self.assertEqual(
            gen.norm(gen.flow.tokens("2,000원 이상")),
            gen.norm(gen.flow.tokens("5원 이상!")),
        )
        a = gen.flow.record("점수", "max", extra="sum")
        b = gen.flow.record("금액", "sum", extra="max")
        self.assertEqual(gen.signature(a), gen.signature(b))
        self.assertFalse(
            gen.flow.allowed(gen.flow.record("금액", "mean", where=("lo", 15)))
        )


if __name__ == "__main__":
    unittest.main()
