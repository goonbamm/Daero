"""Run python3 research/comparison/six/test_overlap.py without the scale data."""

import hashlib
import io
import json
import unicodedata
import unittest

if __package__:
    from .overlap import Goals
else:
    from overlap import Goals


class OverlapTest(unittest.TestCase):
    def test_matches_and_internal_duplicates(self):
        rows = [
            {"id": "a", "text": "남은 거리 1,200km!"},
            {"id": "b", "text": "남은 거리 7.5KM"},
            {"id": "c", "text": "남은거리7km"},
            {"id": "d", "text": "총 거리 7km"},
        ]
        goals = Goals(rows)
        self.assertEqual(
            goals.summary()["duplicates"],
            {"exact": [], "normalized": [["a", "b"]], "compact": [["a", "b", "c"]]},
        )
        # The raw file includes a repeated prompt and an unrelated target field.
        line = json.dumps({"text": rows[0]["text"], "label": rows[3]["text"]})
        raw = (line + "\r\n").encode() * 2
        report = goals.scan(io.BytesIO(raw), jsonl=True)
        self.assertEqual(report["rows"], 2)
        self.assertEqual(report["sha256"], hashlib.sha256(raw).hexdigest())
        self.assertEqual(
            report["matches"],
            {"exact": ["a"], "normalized": ["a", "b"], "compact": ["a", "b", "c"]},
        )

    def test_unicode_and_word_boundaries(self):
        goals = Goals([{"id": 1, "text": "용지 200장"}])
        nfd = unicodedata.normalize("NFD", "용지 10장")
        self.assertEqual(
            goals.scan([nfd])["matches"], {"normalized": [1], "compact": [1]}
        )
        self.assertEqual(goals.scan(["용 지 1 00장"])["matches"], {"compact": [1]})
        self.assertEqual(goals.scan(["용지 200장 추가"])["matches"], {})

    def test_generated_prompt_hash(self):
        goals = Goals([{"id": 1, "text": "테스트"}])
        texts = ["하나\n둘", "셋", "셋"]
        raw = '"하나\\n둘"\n"셋"\n"셋"\n'.encode()
        report = goals.scan(iter(texts))
        self.assertEqual(report["rows"], 3)
        self.assertEqual(report["sha256"], hashlib.sha256(raw).hexdigest())

    def test_invalid_goals(self):
        row = {"id": "a", "text": "모의 요청"}
        for bad in ([], [row, row], [{}], [dict(row, text="...")], [dict(row, id="")]):
            with self.subTest(rows=bad), self.assertRaises(ValueError):
                Goals(bad)


if __name__ == "__main__":
    unittest.main()
