"""Masked secondary label check. Never changes a locked score or a prompt."""

import argparse
import json
import random
from collections import Counter, defaultdict
from pathlib import Path

from run import key, records
from stats import summarize
from suite import ARMS, cases, loads, save, sha

VOTES = ("Y", "N", "U")
SEEDS = (70784, 70785)


def eligible(row):
    return not row["row"].get("error") and all(
        row["score"][k] for k in ("initial", "stable", "numeric")
    )


def material(path):
    result = summarize(path)
    assert result["mode"] == "qwen" and result["matchedGoals"] == 48
    assert not result["unstarted"] and not result["missing"]
    return [row for row in records(path) if row["event"] == "trial" and eligible(row)]


def trials(rows, goals):
    table = {g["id"]: g for g in goals}
    unique = defaultdict(list)
    for r in rows:
        assert r["actionMs"] is not None
        labels = r["row"]["labels"]
        assert len(labels) == 3
        unique[r["id"], *labels].append(key(r))
    output = []
    # Reuse a single judgment for identical visible labels on the same goal.
    for (gid, *labels), keys in unique.items():
        output.append((table[gid]["text"], labels, keys, None))
    # Six balanced checks of each kind. Skip duplicates of actual cases.
    used = set(unique)
    for want in ("Y", "N"):
        count = 0
        for i, g in enumerate(goals * 2):
            names = [*g["inputs"], g["output"]]
            if i >= len(goals):
                # If almost every candidate reproduces the canonical labels,
                # show the same values with the author's units appended.
                names = [f"{n} ({u})" for n, u in zip(names, g["units"], strict=True)]
            if want == "N":
                names[2] = "도착 예정 시각" if g["units"][2] != "시각" else "남은 현금"
            sig = (g["id"], *names)
            if sig in used:
                continue
            output.append((g["text"], names, [], want))
            used.add(sig)
            count += 1
            if count == 6:
                break
        assert count == 6
    return output


def ballot(items, seed):
    order = list(range(len(items)))
    random.Random(seed).shuffle(order)
    return [
        {"key": f"{index:03d}", "request": items[j][0], "labels": items[j][1]}
        for index, j in enumerate(order, 1)
    ], order


def decisions(items, seed, answers):
    questions, order = ballot(items, seed)
    assert {q["key"] for q in questions} == set(answers)
    result = {}
    for question, j in zip(questions, order, strict=True):
        answer = answers[question["key"]]
        assert answer in VOTES
        result[j] = answer
    return result


def tally(items, answers, rows):
    flat = {key(r): r for r in rows}
    ratings = [decisions(items, s, a) for s, a in zip(SEEDS, answers, strict=True)]
    controls = [i for i, item in enumerate(items) if item[3] is not None]
    valid = [i for i, item in enumerate(items) if item[2]]
    check = [sum(v[i] == items[i][3] for i in controls) for v in ratings]
    counts = Counter("".join(v[i] for v in ratings) for i in valid)
    review = {
        "uniqueVisibleCases": len(valid),
        "expandedTrials": len(rows),
        "controlCount": len(controls),
        "controlMatches": check,
        "equalVotes": sum(counts[k + k] for k in VOTES),
        "votePairs": dict(sorted(counts.items())),
    }
    cells = {}
    for i in valid:
        for k in items[i][2]:
            assert k not in cells
            cells[k] = "".join(v[i] for v in ratings)
    assert cells.keys() == flat.keys()
    review["byArm"] = {}
    for arm in ARMS:
        subset = [k for k in flat if k[1] == arm]
        strict = {k for k in subset if flat[k]["score"]["passed"]}
        agree = {k for k in subset if cells[k] == "YY"}
        uncertain = {k for k in subset if cells[k] not in ("YY", "NN")}
        review["byArm"][arm] = {
            "behaviorCorrect": len(subset),
            "strict": len(strict),
            "bothAccept": len(agree),
            "bothAcceptBy30": sum(flat[k]["actionMs"] <= 30000 for k in agree),
            "acceptOutsideRubric": sorted(k[0] for k in agree - strict),
            "rejectInsideRubric": sorted(k[0] for k in strict if cells[k] == "NN"),
            "uncertainOrSplit": sorted(k[0] for k in uncertain),
            "votes": {k[0]: cells[k] for k in subset},
        }
    return review


def collect(path, votes):
    rows = material(path)
    items = trials(rows, cases())
    data = tally(items, list(map(loads, votes)), rows)
    return {"source": sha(path), "votes": list(map(sha, votes)), **data}


if __name__ == "__main__":
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument("log", type=Path)
    part = p.add_mutually_exclusive_group(required=True)
    part.add_argument(
        "--prepare", type=Path, help="New location for two masked ballots"
    )
    part.add_argument("--votes", type=Path, nargs=2)
    a = p.parse_args()
    if a.prepare:
        entries = trials(material(a.log), cases())
        for i, seed in enumerate(SEEDS, 1):
            questions, _ = ballot(entries, seed)
            directory = a.prepare / str(i)
            directory.mkdir(parents=True)
            save(directory / "ballot.json", questions)
            print(i, len(questions))
    else:
        print(json.dumps(collect(a.log, a.votes), indent=2, allow_nan=False))
