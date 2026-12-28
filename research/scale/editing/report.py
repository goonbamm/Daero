"""Cross-check stored recording apps after deletion, undo, reset and reuse."""

import argparse
import gzip
import json
import math
import subprocess
import sys
from collections import Counter
from fractions import Fraction
from pathlib import Path

HERE = Path(__file__).resolve().parent
BASE = HERE.parent
sys.path.insert(0, str(BASE.parent / "comparison/six"))
from markdown_table import table


def load():
    collected = []
    for study in ("width", "projection", "factors", "local"):
        folder = BASE / study
        goals = {g["id"]: g for g in json.loads((folder / "goals.json").read_bytes())}
        if study == "width":
            for name in ("228k", "2m", "published", "natural403"):
                raw = (folder / "predictions" / f"{name}.json.gz").read_bytes()
                content = json.loads(gzip.decompress(raw))
                assert content["model"] == name
                for item in content["rows"]:
                    g = goals[item["id"]]
                    g = dict(g, metrics=[g["op"]], condition=None, threshold=None)
                    collected.append(
                        task(study, name, item, g, item["result"] == "pass")
                    )
            continue
        sources = ("published", "228k", "2m") if study == "projection" else ("first",)
        for src in sources:
            data = (folder / "results" / f"{src}.jsonl").read_bytes()
            rows = [json.loads(line) for line in data.splitlines()]
            assert rows[-1]["count"] == len(rows) - 2
            for item in rows[1:-1]:
                name = item["arm"]
                if study == "projection":
                    name = f"{src} · {name}"
                g = goals[item["id"]]
                if g.get("external"):
                    assert item["score"]["reason"] == "external"
                    continue
                collected.append(
                    task(study, name, item, g, item["score"]["verdict"] == "pass")
                )
    assert len(collected) == len({tuple(t["id"]) for t in collected}) == 18 * 64
    groups = Counter(tuple(t["id"][:2]) for t in collected)
    assert len(groups) == 18 and set(groups.values()) == {64}
    return collected


def task(study, name, item, g, ok):
    assert item["id"] == g["id"]
    return {
        "id": [study, name, item["id"]],
        "goal": g,
        "prediction": item["prediction"],
        "events": sequence(g) if ok else None,
        "reassess": study == "width",
    }


def sequence(g):
    t = g["threshold"]
    xs = (
        [0, 4, 0, 9, 3, 1, 12, 2]
        if t is None
        else [t, t + 2, t - 1, t + 1, t, t - 2, t + 3, t + 4]
    )
    names = ["봄", "봄날", "별", "봄", "봄날", "봄", "별", "봄날"]
    return [
        *(
            {"op": "add", "key": key, "value": x}
            for key, x in zip(names, xs, strict=True)
        ),
        {"op": "delete", "index": 6},
        {"op": "delete", "index": 2},
        {"op": "undo"},
        {"op": "undo"},
        {"op": "reset"},
        {"op": "add", "key": "처음", "value": (t or 0) + 7},
    ]


def aggregate(metric, xs):
    if not xs:
        return 0
    if metric == "mean":
        return Fraction(sum(xs), len(xs))
    return {"count": len, "sum": sum, "min": min, "max": max}[metric](xs)


def reference(g, events):
    """Use exact arithmetic and plain lists, independently of VM/graph logic."""
    entries = []
    deleted = []
    for e in events:
        match e["op"]:
            case "add":
                entries.append((e["key"], e["value"]))
            case "delete":
                i = e["index"]
                deleted.append((i, entries.pop(i)))
            case "undo":
                i, entry = deleted.pop()
                entries.insert(i, entry)
            case "reset":
                entries.clear()
                deleted.clear()
            case _:
                raise ValueError(e["op"])
        groups = {} if g["scope"] == "group" else {None: []}
        for key, x in entries:
            if g["condition"] == "ge" and x < g["threshold"]:
                continue
            if g["condition"] == "gt" and x <= g["threshold"]:
                continue
            groups.setdefault(key if g["scope"] == "group" else None, []).append(x)
        yield (
            len(entries),
            {
                key: [aggregate(m, xs) for m in g["metrics"]]
                for key, xs in groups.items()
            },
        )


def matches(frame, size, expected):
    cells = frame["values"]
    got = {k: ns for k, *ns in cells}
    if size != frame["size"] or len(got) != len(cells) or got.keys() != expected.keys():
        return False
    return all(
        len(got[k]) == len(values)
        and all(
            type(n) in (int, float) and math.isclose(n, v, abs_tol=1e-7, rel_tol=0)
            for n, v in zip(got[k], values, strict=True)
        )
        for k, values in expected.items()
    )


def render():
    inputs = load()
    payload = [x for x in inputs if x["reassess"] or x["events"]]
    proc = subprocess.run(
        ["node", HERE / "replay.mjs"],
        input=json.dumps(payload, ensure_ascii=False).encode(),
        stdout=subprocess.PIPE,
        check=True,
    )
    records = [json.loads(line) for line in proc.stdout.splitlines()]
    after = {}
    counts = {}
    failures = []
    numbers = 0
    for x, row in zip(payload, records, strict=True):
        assert row["id"] == x["id"]
        study, name, gid = x["id"]
        if x["reassess"]:
            case = after.setdefault(name, {"total": 0, "gained": [], "lost": []})
            ok = row["strict"] == "pass"
            case["total"] += int(ok)
            if ok and not x["events"]:
                case["gained"].append(gid)
            if not ok and x["events"]:
                case["lost"].append(gid + " · " + row["strict"])
        if not x["events"]:
            assert row["changes"] is None
            continue
        c = counts.setdefault((study, name), Counter())
        c["pass"] += 1
        result = row["changes"]
        frames = result["frames"]
        c["frames"] += len(frames)
        assert len(frames) + (result["error"] is not None) <= len(x["events"])
        if result["error"] is None:
            assert len(frames) == len(x["events"])
        problems = []
        for i, (size, values) in enumerate(reference(x["goal"], x["events"])):
            if i >= len(frames):
                problems.append([i + 1, result["error"]])
                break
            numbers += sum(len(r) - 1 for r in frames[i]["values"])
            if not matches(frames[i], size, values):
                problems.append([i + 1, x["events"][i]["op"]])
        if problems:
            failures.append([study, name, gid, *problems[0]])
        else:
            c["matched"] += 1
    assert len(counts) == 18
    totals = sum(counts.values(), Counter())
    parts = [
        "# 저장한 기록 앱의 상태 변경 검사",
        "[방법과 해석](README.md) · [실행 코드](replay.mjs) · [독립 계산](report.py)",
        "## 모델 크기 실험을 후속 검사기로 다시 채점",
        "각 행은 64문항이다. 추가와 탈락은 후속 기준을 적용했을 때 판정이 달라지는 모든 문항이다. 문항 옆 영문은 후속 검사기가 가장 먼저 발견한 차이다.",
        table(
            "모델|최초 통과|후속 통과|추가|탈락",
            (
                [
                    name,
                    counts["width", name]["pass"],
                    a["total"],
                    ", ".join(a["gained"]) or "—",
                    ", ".join(a["lost"]) or "—",
                ]
                for name, a in after.items()
            ),
        ),
        "## 원래 통과한 모든 프로그램에 추가 조작",
        f"최초 평가를 통과한 프로그램 {totals['pass']}건에 대해 상태 {totals['frames']:,}개와 집계 결과 {numbers:,}개를 대조했다. 프로그램 {totals['matched']}건이 모든 검사를 통과했다. 같은 목적과 프로그램이 여러 번 포함될 수 있다.",
        table(
            "실험|방식|원래 통과|추가 검사 통과|확인한 상태",
            (
                [study, name, c["pass"], c["matched"], c["frames"]]
                for (study, name), c in sorted(counts.items())
            ),
        ),
    ]
    if failures:
        parts += [table("실험|방식|문항|첫 실패 순번|동작", failures)]
    return "\n\n".join(parts) + "\n"


if __name__ == "__main__":
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument("--check", action="store_true")
    args = p.parse_args()
    if not __debug__:
        p.error("Enable assertions")
    result = render()
    if args.check:
        assert result == (HERE / "TABLES.md").read_text()
        print("Verified archive replays and reference values after state changes.")
    else:
        print(result, end="")
