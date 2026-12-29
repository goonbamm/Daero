"""Phase 1. Bound a pure threshold/dwell intervention on the published direct trace."""

import gzip
import json

from common import BASE, read


def probe():
    with gzip.open(BASE / "results/runs.jsonl.gz") as f:
        runs = [json.loads(b) for b in f]
    targets = {r["id"]: r["target"] for r in read(BASE / "blind.jsonl")}
    out = []
    for confidence in [0.55, 0.8, 0.95, 0.99]:
        for dwell in [1, 2, 3]:
            stable = wrong = clean = outside = 0
            for case in runs:
                if case["id"] not in targets:
                    continue
                events = next(
                    r["events"] for r in case["runs"] if r["mode"] == "direct"
                )
                target = targets[case["id"]]
                history = []
                for i, e in enumerate(events[:-1]):
                    last = events[i + 1 - dwell : i + 1]
                    key = e["prediction"]
                    visible = (
                        key
                        and len(last) == dwell
                        and all(
                            j["prediction"] == key and j["confidence"] >= confidence
                            for j in last
                        )
                    )
                    history.append((e["ready"], key if visible else None))
                miss = any(x and x != target for _, x in history)
                if target is None:
                    outside += int(miss)
                    continue
                wrong += int(miss)
                early = False
                if events[-1]["prediction"] == target:
                    for ms, x in reversed(history):
                        if x != target:
                            break
                        if ms < case["duration"]:
                            early = True
                stable += early
                clean += early and not miss
            out.append(
                {
                    "confidence": confidence,
                    "dwell": dwell,
                    "early": stable,
                    "wrong": wrong,
                    "cleanEarly": clean,
                    "outsideDraft": outside,
                }
            )
    return out


if __name__ == "__main__":
    print(json.dumps(probe(), indent=2))
