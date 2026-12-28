"""Check exact and normalized text reuse against training, dev and public regressions."""

import json
import re

from augment import augment
from data import HERE, stream, tokens, training


def read(f):
    return json.loads((HERE / f).read_text())


def key(s):
    return tuple(re.sub(r"^\d.*$", "#", t) for t in tokens(s))


def main():
    training_texts = [s for s, _ in training("teacher", 20480)] + [
        s for s, _ in augment(12288)
    ]
    dev = [s for s, _ in stream(384, 772)] + [s for s, _ in augment(384, 772)]
    dev.extend(
        row["text"]
        for f in [
            "reading.json",
            "pilot.json",
            "contrast.json",
            "../wiring/open.json",
            "../wiring/targeted.json",
        ]
        for row in read(f)
    )
    exam = read("open.json") + read("targeted.json")

    def count(texts):
        exact = set(texts)
        normalized = {key(x) for x in texts}
        return {
            "n": len(texts),
            "exact": [x["id"] for x in exam if x["text"] in exact],
            "normalized": [x["id"] for x in exam if key(x["text"]) in normalized],
        }

    print(
        json.dumps(
            {
                "train": count(training_texts),
                "development": count(dev),
                "exam": len(exam),
                "uniqueNormalized": len({key(x["text"]) for x in exam}),
            },
            indent=2,
        )
    )


if __name__ == "__main__":
    main()
