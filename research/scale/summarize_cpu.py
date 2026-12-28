"""Check the frozen CPU evidence and report paired counts for each seed."""

import hashlib
import json
from collections import Counter
from pathlib import Path
from statistics import median
from zipfile import ZipFile

from paired import changes, checked

CPU = Path(__file__).parent / "cpu"
ARMS = ("228k-32768", "228k-300000", "tune-repeat", "tune-plain", "tune-natural")
SEEDS = (403, 404, 405)


def read(name):
    return json.loads((CPU / (name + ".json")).read_bytes())


def digest(data):
    return hashlib.sha256(data).hexdigest()


def summarize():
    if not __debug__:
        raise RuntimeError("Do not disable evidence checks")
    tasks = read("fresh")
    audit = read("fresh-audit")
    fresh = read("fresh-results")
    assert (
        digest((CPU / "fresh.json").read_bytes())
        == audit["fresh_sha256"]
        == fresh["fresh_sha256"]
    )
    assert len(tasks) == 64 and audit["overlap_reserved"] == 0
    assert not any(row["overlap"] for row in audit["corpus"].values())
    assert all(
        read(style + "-check")["passed"] for style in ["natural", "plain", "repeat"]
    )
    results = {}
    success = {}
    with ZipFile(CPU / "weights.zip") as z:
        for name, row in fresh["reports"].items():
            before = name == "original"
            dev = read("original" if before else name + "/int8")
            checked(dev)
            r = None
            if before:
                assert (
                    digest((CPU.parents[2] / "public/flow-weights.js").read_bytes())
                    == dev["model"]["published_sha256"]
                    == row["sha"]
                )
            else:
                arm, seed = name.rsplit("-", 1)
                assert arm in ARMS and int(seed) in SEEDS
                r = read(name + "/report")
                log = (CPU / name / "training.jsonl").read_text().splitlines()
                assert json.loads(log[-1]) == r
                assert (
                    digest(z.read(f"js-{name}/candidate.js"))
                    == row["sha"]
                    == dev["browser_weights_sha256"]
                )
                assert (
                    r["device"] == "cpu"
                    and r["seed"] == int(seed)
                    and r["parameters"] == 228428
                )
                assert r["batch_size"] == 64 and r["validation"]["rows"] == 4096
                tuned = arm.startswith("tune-")
                assert r["steps"] == (384 if tuned else 4688)
                assert r["rows_seen"] == (
                    24576 if tuned else (300000 if arm == "228k-300000" else 300032)
                )
                assert r["rows"] == (12288 if tuned else int(arm.split("-")[1]))
                data = arm.removeprefix("tune-") if tuned else "train"
                assert r["files"] == {
                    split: audit["corpus"][key]["sha256"]
                    for split, key in (("train", data), ("valid", "valid"))
                }
                parent = read("228k-300000-" + seed + "/report")
                if tuned:
                    assert r["parent_checkpoint_sha256"] == parent["checkpoint_sha256"]
                else:
                    assert r["first_update"] == parent["first_update"]
                fp32 = read(name + "/float")
                checked(fp32)
                for k, v in dev["model"].items():
                    assert v == fp32["model"][k] == r[k]
            counts = Counter(v["result"] for v in row["rows"])
            assert len(row["rows"]) == 64 and counts == Counter(row["summary"])
            success[name] = [v["result"] == "pass" for v in row["rows"]]
            results[name] = {
                "exact": None if before else r["validation"]["exact"],
                **dev["summary"],
                "fresh": counts["pass"],
                "declined": counts["declined"],
            }
    assert len(results) == 16
    medians = {
        arm: {
            k: median(results[f"{arm}-{s}"][k] for s in SEEDS)
            for k in results["original"]
        }
        for arm in ARMS
    }
    deltas = {}
    for seed in SEEDS:
        for start, finish in (
            (ARMS[0], ARMS[1]),
            (ARMS[3], ARMS[4]),
            ("original", ARMS[4]),
        ):
            a = start if start == "original" else f"{start}-{seed}"
            b = f"{finish}-{seed}"
            deltas[f"{a} to {b}"] = changes(success[a], success[b], list(range(1, 65)))
    return {
        "individual": results,
        "medians": medians,
        "fresh_changes_one_based": deltas,
    }


if __name__ == "__main__":
    print(json.dumps(summarize(), indent=2))
