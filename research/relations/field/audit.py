"""Independently count product outcomes from the first responses, without a planner."""

import gzip
import json
import sys
from collections import Counter
from hashlib import sha256
from pathlib import Path
from statistics import median

ARMS = ("release", "guarded", "lab")


def digest(data):
    return sha256(data).hexdigest()


def token(item, source, tools):
    raw = json.dumps(
        ["research-goal-mask-v1", item, source, tools],
        ensure_ascii=False,
        separators=(",", ":"),
    ).encode()
    return digest(raw)[:14]


def check_authors(directory):
    seal = json.loads((directory / "authors.sha256.json").read_bytes())
    goals = []
    for name in ("A", "B", "HX"):
        raw = (directory / (name + ".json")).read_bytes()
        assert digest(raw) == seal[name]
        goals += json.loads(raw)
    assert goals == json.loads((directory / "goals.json").read_bytes())
    ids = [g["id"] for g in goals]
    assert len(ids) == len(set(ids)) == 64
    assert Counter(x[0] for x in ids) == {"A": 16, "B": 16, "H": 16, "X": 16}
    return {g["id"]: g["text"] for g in goals}


def trace(directory, goals):
    raw = gzip.decompress((directory / "trace.jsonl.gz").read_bytes())
    assert digest(raw) == (directory / "trace.sha256").read_text().strip()
    meta, *rows = [json.loads(s) for s in raw.splitlines()]
    assert len(rows) == meta["attempts"] == 192
    ids = sorted(goals, key=lambda i: digest(i.encode()))
    order = ["RGL", "GLR", "LRG", "RLG", "LGR", "GRL"]
    for n, item in enumerate(ids):
        trio = rows[3 * n : 3 * n + 3]
        assert all(t["id"] == item and t["text"] == goals[item] for t in trio)
        assert "".join(t["arm"][0].upper() for t in trio) == order[n % 6]
        for t in trio:
            assert t["failed"] or t["submitCount"] == 1
    return rows


def verify(directory):
    goals = check_authors(directory)
    rows = trace(directory, goals)
    scores = json.loads((directory / "score.json").read_bytes())
    screens = json.loads((directory / "render.json").read_bytes())["rows"]
    visible = {
        u["token"]
        for u in screens
        if u["pass"] and u["entries"] and all(e["pass"] for e in u["entries"])
    }
    agreement = []
    for i in ("1", "2"):
        verdicts = json.loads((directory / ("review" + i + ".json")).read_bytes())
        agreement.append({v["token"] for v in verdicts if v["verdict"] == "test"})
    for cohort, prefix in [
        ("free", "AB"),
        ("targeted", "H"),
        ("outside", "X"),
        ("all", "ABHX"),
    ]:
        for arm in ARMS:
            trials = [t for t in rows if t["id"][0] in prefix and t["arm"] == arm]
            stats = scores["table"][cohort][arm]
            assert stats["n"] == len(trials)
            counts = Counter()
            solved = []
            for r in trials:
                if r["failed"]:
                    counts["wrong"] += 1
                    counts["errors"] += 1
                    continue
                if r["declined"]:
                    counts["declined"] += 1
                    continue
                assert r["response"] == "committed"
                key = token(r["id"], r["source"], r["tools"])
                assert key in scores["votes"]
                eligible = (
                    r["id"][0] != "X" and key in agreement[0] & agreement[1] & visible
                )
                if r["source"]:
                    vm = scores["votes"][key]["vm"]
                    eligible = eligible and bool(
                        vm
                        and vm["pass"]
                        and vm["events"]
                        and all(e["pass"] for e in vm["events"])
                    )
                if not eligible:
                    counts["wrong"] += 1
                    continue
                route = r["route"]
                own = (
                    arm == "release"
                    or (arm == "guarded" and route == "Flow Transformer · 결과 확인")
                    or (
                        arm == "lab"
                        and route in ["Daero · 관계 모델", "Daero · 타입 규칙"]
                    )
                )
                counts["direct" if own else "fallback"] += 1
                counts["success"] += 1
                for ms in (250, 1000, 2000):
                    if r["ms"] <= ms:
                        counts["correct" + str(ms)] += 1
                solved.append(r["id"])
            for field in (
                "direct",
                "fallback",
                "success",
                "wrong",
                "declined",
                "errors",
                "correct250",
                "correct1000",
                "correct2000",
            ):
                assert counts[field] == stats[field], (
                    cohort,
                    arm,
                    field,
                    counts[field],
                    stats[field],
                )
            assert sorted(solved) == sorted(stats["ids"])
            times = [r["ms"] for r in trials if r.get("ms") is not None]
            if times:
                assert median(times) == stats["allMs"]["p50"]
    print(
        "Independent count checked 192 product trials across four cohorts, including wrong responses and deadlines."
    )


if __name__ == "__main__":
    if not __debug__:
        raise RuntimeError("Run with Python assertions enabled")
    verify(
        Path(sys.argv[1])
        if len(sys.argv) > 1
        else Path(__file__).resolve().parent / "data"
    )
