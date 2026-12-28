"""Check locked evidence, paired counts, and a second, offline DOM pass.

Independent label and numerical checks below use Python and literal alternatives
instead of importing the original JavaScript scoring functions. Python 3.12,
no third-party dependencies. No calls to the model, Git, or the network.
"""

import argparse
import hashlib
import json
import math
import re
import unicodedata
from collections import Counter
from datetime import datetime
from pathlib import Path

from run import key, records
from stats import summarize
from suite import HERE, PILOT, loads, sha, verify


def clean(s):
    return "".join(unicodedata.normalize("NFC", s).lower().split())


def labels_agree(g, labels):
    if len(labels) != 3 or clean(labels[0]) == clean(labels[1]):
        return False
    for wanted, actual in zip((*g["roles"], g["out"]), labels, strict=True):
        assert not re.search(r"[.\\[\]{}()*+^$?]", wanted)
        if not any(clean(token) in clean(actual) for token in wanted.split("|")):
            return False
    return True


def close(a, b):
    return (
        type(a) in (int, float)
        and math.isfinite(a)
        and math.isclose(a, b, rel_tol=0, abs_tol=0.001)
    )


def passes(g, observed):
    if observed.get("error") or not labels_agree(g, observed.get("labels", [])):
        return False
    expected = [
        1,
        1,
        g["initial"],
        g["firstEdit"]["expected"],
        g["firstEdit"]["expected"],
        *g["expected"],
        g["expected"][-1],
        *g["expectedSingles"],
    ]
    values = [
        *observed["initial"],
        observed["initialResult"],
        *observed["first"],
        *observed["readings"],
        observed["retained"],
        *observed["singles"],
    ]
    return len(expected) == len(values) and all(map(close, values, expected))


def check_times(log):
    start = {}
    for row in log:
        stamp = datetime.fromisoformat(row["utc"])
        if row["event"] == "begin":
            assert key(row) not in start
            start[key(row)] = stamp
        elif row["event"] == "trial":
            wall = (stamp - start[key(row)]).total_seconds() * 1000
            # UTC times are recorded to ms, monotonic times to microseconds.
            assert row["checkedMs"] <= wall + 50, (key(row), row["checkedMs"], wall)


def check_header(head, small):
    assert head["lock"] == verify()
    render = head["renderer"]
    reference = loads(HERE / "controls.json")["environment"]
    for k in ["bundle", "lock", "node", "browser"]:
        assert render["environment"][k] == reference[k]
    if small:
        assert render["weights"] == {
            "flow": loads(HERE / "../../scale/cpu/original.json")["model"][
                "published_sha256"
            ],
            "natural403": loads(HERE / "../../scale/cpu/tune-natural-403/int8.json")[
                "browser_weights_sha256"
            ],
        }
    else:
        pilot = loads(PILOT)
        for name, (syntax, example) in pilot["formats"].items():
            instruction = "\n".join(
                [
                    pilot["instruction"],
                    syntax,
                    "Example request:",
                    pilot["example"],
                    "Example answer:",
                    example,
                ]
            )
            assert (
                head["model"]["prefixes"][name]["sha256"]
                == hashlib.sha256(instruction.encode()).hexdigest()
            )


def environment_changes(source, replay, other_host=False):
    """Compare stable inputs even if a reader uses another browser or CPU."""
    original = source["environment"]
    current = replay["environment"]
    assert replay == {**source, "environment": current}
    assert set(current) == set(original)
    diff = sorted(k for k in original if original[k] != current[k])
    allowed = (
        {"cpu", "parallelism", "system", "node", "browser"} if other_host else set()
    )
    assert not set(diff) - allowed, ("Unexpected environment change", diff)
    return diff


def check(path, replay, summary, other_host=False):
    report = summarize(path)
    if summary:
        assert report == loads(summary)
    assert report["closed"]
    log = list(records(path))
    check_times(log)
    for h in log:
        if h["event"] == "header":
            check_header(h, report["mode"] == "small")
    cases = loads(HERE / "goals.json")
    known = {g["id"]: g for g in cases}
    subset = {g["id"] for g in cases[: report["matchedGoals"]]}
    rows = {key(r): r for r in log if r["event"] == "trial"}
    counts = Counter()
    observed = set()
    for k, r in rows.items():
        gid, arm = k
        ok = passes(known[gid], r["row"])
        assert ok == r["score"]["passed"], k
        if ok and gid in subset:
            counts[arm, "final"] += 1
            for t in (1, 10, 30, 60):
                if r["actionMs"] <= 1000 * t:
                    counts[arm, str(t)] += 1
                    if t == 30:
                        observed.add(k)
    for arm, s in report["arms"].items():
        assert s["final"] == counts[arm, "final"]
        for deadline, count in s["within"].items():
            assert count == counts[arm, deadline]
    left = report["reference"]
    for other, pair in report["pairs"].items():
        for gid in subset:
            x, y = (gid, left) in observed, (gid, other) in observed
            bucket = (
                "both" if x and y else "wins" if x else "losses" if y else "neither"
            )
            assert gid in pair["within30"][bucket]
    out = {"log": sha(path), "trials": len(rows), "primaryAgreement": len(rows)}
    if replay:
        rerun = list(records(replay))
        check_times(rerun)
        check_headers = [h for h in rerun if h["event"] == "header"]
        assert check_headers and rerun[-1]["event"] == "end" and rerun[-1]["complete"]
        if other_host:
            out["changedEnvironmentKeys"] = []
        for h in check_headers:
            assert h["source"] == out["log"] and h["mode"] == "replay"
            assert h["lock"] == report["lock"]
            changed = environment_changes(log[0]["renderer"], h["renderer"], other_host)
            if other_host:
                out["changedEnvironmentKeys"].append(changed)
        readbacks = [r for r in rerun if r["event"] == "trial"]
        assert [key(r) for r in readbacks] == list(rows)
        diffs = {"raw": [], "row": [], "score": []}
        for r in readbacks:
            k = key(r)
            assert r["sha256"] == hashlib.sha256(r["raw"].encode()).hexdigest()
            for tag, field in (
                ("sameRaw", "raw"),
                ("sameObservation", "row"),
                ("sameScore", "score"),
            ):
                equal = r[field] == rows[k][field]
                assert r[tag] == equal
                if not equal:
                    diffs[field].append(list(k))
            assert passes(known[k[0]], r["row"]) == r["score"]["passed"]
        out.update(replay=sha(replay), replayed=len(readbacks), differences=diffs)
    return out


if __name__ == "__main__":
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument("log", type=Path)
    p.add_argument("--replay", type=Path)
    p.add_argument("--summary", type=Path)
    p.add_argument(
        "--other-host",
        action="store_true",
        help="Allow listed replay host/version changes and report them",
    )
    args = p.parse_args()
    print(
        json.dumps(
            check(args.log, args.replay, args.summary, args.other_host), indent=2
        )
    )
