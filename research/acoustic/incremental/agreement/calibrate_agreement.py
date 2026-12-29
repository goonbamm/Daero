"""Post hoc development diagnostics. Only previously released recordings enter here."""

import argparse
import json
from dataclasses import asdict
from pathlib import Path

import numpy as np
from paths import CONTEXT

# isort: split
from calibrate import table, timings
from common import read
from consensus import HEAD, Rule, gate, proposals
from increment import Weights
from live import Staged
from policy import estimates
from splits import rows


def candidates():
    # The first row checks shorter padding alone. No fits or per-goal thresholds.
    yield Rule(0, 0, 0)
    for mix in (0.0, 0.35, 0.50):
        for draft, final in [
            (0.4, 0.4),
            (0.5, 0.5),
            (0.6, 0.6),
            (0.65, 0.5),
            (0.75, 0.55),
            (0.8, 0.6),
            (0.85, 0.85),
        ]:
            yield Rule(mix, draft, final)
        for draft, final in [(0.3, 0.3), (0.4, 0.4), (0.5, 0.35), (0.6, 0.4)]:
            yield Rule(mix, draft, final, True)


def cached(utterances, folder, compact):
    heads = Weights(HEAD), Weights(HEAD / "extra")
    a, b, lengths = [], [], []
    for row in utterances:
        with np.load(folder / (row["id"] + ".npz"), allow_pickle=False) as f:
            x, before, samples = f["x"], int(f["before"]), int(f["samples"])
            if "trail" in f:
                # The scoring duration excludes trailing silence. Padding includes it.
                samples += 16 * int(f["trail"])
        end = ((samples + 5119) // 5120) * 8 if compact else len(x)
        assert before < end <= len(x)
        chunks = [x[i : i + 8] for i in range(0, before, 8)] + [x[before:end]]
        lengths.append(len(chunks))
        for head, dest in zip(heads, (a, b), strict=True):
            current = head.stream()
            dest.extend(current.advance(chunk) for chunk in chunks)
    return np.stack(a), np.stack(b), np.cumsum(lengths)


def score(utterances, folder, compact, rules):
    a, b, offsets = cached(utterances, folder, compact)
    limits = timings(utterances, folder)
    base = Staged(HEAD).settings.policy
    records = []
    for rule in rules:
        z, index = proposals(a, b, rule.mix, rule.core)
        thresholds = np.full(len(z), rule.draft)
        thresholds[offsets - 1] = rule.final
        steps = estimates(gate(z, index, thresholds))
        series = [steps[i:j] for i, j in zip([0, *offsets[:-1]], offsets, strict=True)]
        result = table(utterances, series, limits, base)
        records.append(
            {
                k: result[k]
                for k in (
                    "final",
                    "early40",
                    "clean40",
                    "wrong",
                    "outsideDraft",
                    "false",
                )
            }
        )
    return records


def diagnose(work, old):
    rules = list(candidates())
    dev = rows()[1]
    retired = read(CONTEXT / "data/holdout.jsonl")
    reads = [{"target": None, "id": "read" + str(j)} for j in range(64)]
    result = [{"rule": asdict(r)} for r in rules]
    for key, utterances, folder in [
        ("dev", dev, work / "cache"),
        ("shift", dev, work / "jitter"),
        ("retired", retired, old),
        ("read", reads, old),
    ]:
        for item, values in zip(
            result, score(utterances, folder, True, rules), strict=True
        ):
            item[key] = values
            baseline = item["rule"]
            if baseline["draft"] == 0:
                item[key + "500"] = score(utterances, folder, False, rules[:1])[0]
    assert result[0]["retired500"]["final"] == 99
    assert result[0]["read500"]["false"] == 19
    return result


if __name__ == "__main__":
    p = argparse.ArgumentParser()
    p.add_argument("work", type=Path)
    p.add_argument("retired", type=Path)
    a = p.parse_args()
    print(json.dumps(diagnose(a.work, a.retired), indent=2))
