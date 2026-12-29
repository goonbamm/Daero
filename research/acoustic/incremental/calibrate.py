"""Select policy and architecture on development utterances only, before test writing."""

import argparse
import json
from dataclasses import asdict
from pathlib import Path

import numpy as np
from common import DATA, read
from lexical import Blend, fuse
from policy import Decision, Policy, estimates, summarize


def timings(rows, cache):
    # Use an explicit planning margin. Full measurements use the real cost of each block.
    limits = []
    for row in rows:
        with np.load(cache / (row["id"] + ".npz"), allow_pickle=False) as f:
            duration = float(f["samples"]) / 16
            n = int(f["before"]) // 8
        limits.append([480 + i * 320 + 40 < duration for i in range(n)])
    return limits


def table(rows, series, limits, policy):
    m = summarize(rows, series, policy)
    early = safe = 0
    for row, seq, flags in zip(rows, series, limits, strict=True):
        target = row["target"]
        if target is None:
            continue
        d = Decision(policy)
        pred = [d.accept(e, False) for e in seq[:-1]]
        if d.accept(seq[-1], True) != target:
            continue
        ok = False
        for k, before in zip(pred[::-1], flags[::-1], strict=True):
            if k != target:
                break
            if before:
                ok = True
                break
        if ok:
            early += 1
            safe += not any(x and x != target for x in pred)
    return {**m, "early40": early, "clean40": safe}


def development_rank(m):
    # All four targets matter. Time budgets are measured separately on PCM.
    f, e, w, o = (
        m["final"] / m["n"],
        m["early40"] / m["n"],
        m["wrong"] / m["n"],
        m["false"] / m["outside"],
    )
    gaps = [
        max(0, t - x)
        for t, x in zip([0.75, 0.70, -0.15, -0.10], [f, e, -w, -o], strict=True)
    ]
    quality = (
        f
        + e
        + 0.25 * m["clean40"] / m["n"]
        - 0.45 * w
        - 0.65 * o
        - 0.15 * m["outsideDraft"] / m["outside"]
    )
    return round(quality - 3 * sum(gaps) - max(gaps), 5)


def regression(sample, policy):
    if sample is None:
        return True
    series, goal = sample
    decision = Decision(policy)
    for e in series[:-1]:
        decision.accept(e, False)
    return decision.accept(series[-1], True) == goal


def tune(rows, seq, limits, sample=None, stress=None, *, extended=False):
    # No per-command policy or ASR phrase list. Consider the weakest evidence
    # in a finished plan as well as the explicit support decision.
    snapshot = []
    ends = [(v, 0.33) for v in (0.20, 0.50, 0.80, 0.95, 0.995)] + [
        (0.5, 0.80),
        (0.5, 0.93),
        (0.5, 0.98),
        (0.95, 0.90),
        (0.95, 0.98),
    ]
    drafts = [
        (0.35, 0.60, 1),
        (0.60, 0.72, 1),
        (0.82, 0.80, 1),
        (0.93, 0.90, 1),
        (0.55, 0.67, 2),
        (0.80, 0.80, 2),
    ]
    if extended:
        ends.append((0.90, 0.33))
        drafts.append((0.15, 0.55, 1))
    for end, minimum in ends:
        for draft, threshold, dwell in drafts:
            for neutral in (0.0, 0.96, 0.997, 0.99995):
                for keep in [False, True] if end > 0.50 else [False]:
                    policy = Policy(
                        end, draft, threshold, dwell, minimum, neutral, keep
                    )
                    m = table(rows, seq, limits, policy)
                    rank = development_rank(m)
                    jitter = None
                    if stress is not None:
                        jitter = table(rows, *stress, policy)
                        rank = round((rank + development_rank(jitter)) / 2, 6)
                    snapshot.append(
                        {
                            "policy": asdict(policy),
                            "metrics": m,
                            "jitter": jitter,
                            "rank": rank,
                            "legacyExample": regression(sample, policy)
                            if sample
                            else None,
                        }
                    )
    return max(snapshot, key=lambda a: (a["legacyExample"] is not False, a["rank"]))


def load(rows, folder):
    with np.load(folder / "dev.npz") as f:
        return [f[r["id"]] for r in rows]


def compare(rows, limits, label, logits, sample=None, *, extended=False):
    seq = [estimates(x) for x in logits]
    n = len(rows)
    assert len(seq) == len(limits) and len(seq) in (n, 2 * n)
    stress = (seq[n:], limits[n:]) if len(seq) > n else None
    seq, limits = seq[:n], limits[:n]
    fixed = table(rows, seq, limits, Policy())
    selected = tune(rows, seq, limits, sample, stress, extended=extended)
    m = selected["metrics"]
    print(
        label,
        "fixed",
        *[fixed[k] for k in ("final", "early40", "wrong", "false")],
        "adjusted",
        *[m[k] for k in ("final", "early40", "wrong", "false")],
        selected["rank"],
        flush=True,
    )
    return {"name": label, "fixed": fixed, **selected}


if __name__ == "__main__":
    p = argparse.ArgumentParser()
    p.add_argument("cache", type=Path)
    p.add_argument("out", type=Path)
    p.add_argument("models", type=Path, nargs="+")
    p.add_argument("--transcript", type=Path)
    args = p.parse_args()
    rows = read(DATA / "dev.jsonl")
    times = timings(rows, args.cache)
    matrix = {}
    results = []
    for model in args.models:
        label = model.parent.name + "/" + model.name
        matrix[label] = load(rows, model)
        results.append(compare(rows, times, label, matrix[label]))
    if args.transcript:
        winner = max(results, key=lambda x: x["rank"])["name"]
        acoustic = matrix[winner]
        text = load(rows, args.transcript)
        results.append(compare(rows, times, "lexical", text))
        for k, pair in enumerate([(0, 0.40), (0.15, 0.30), (0.25, 0.50), (0.40, 0.60)]):
            rule = Blend(*pair)
            combo = [fuse(x, y, rule) for x, y in zip(acoustic, text, strict=True)]
            results.append(
                {
                    **compare(rows, times, "joint" + str(k), combo),
                    "acoustic": winner,
                    "blend": asdict(rule),
                }
            )
    args.out.write_text(json.dumps(results, indent=2) + "\n")
