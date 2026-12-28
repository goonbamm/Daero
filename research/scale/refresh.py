"""Matched short CPU follow-up on natural wording, with fixed data/step budgets."""

import argparse
import copy
import itertools
import json
import random
from collections import Counter
from pathlib import Path

import generate as gen
import train_scale as trainer
from evaluate import FLOW, load_run

from augment import varieties  # isort: skip

flow = gen.flow
STYLES = ("repeat", "plain", "natural")
COUNT = 12288
REPLAY = 4096
SEED = 7189


def alternate(graph, rng):
    g = copy.deepcopy(graph)
    nkeys = sum(n["op"] == "key" for n in g)
    parts = [
        rng.choice(["매번", "여러 번", "그동안의", "하루하루", ""]),
        rng.choice(flow.units[g[0]["unit"]].split("|")),
        "기록에서",
    ]
    if g[5]["op"] == "fixed":
        sign = {"ge": "이상", "lt": "미만", "le": "이하", "gt": "초과"}[g[8]["op"]]
        parts.extend([str(g[5]["value"]), sign + "인 것만"])
    if nkeys:
        parts.append(
            rng.choice(
                ["사람별로", "종류별로", "팀마다", "이름별로"]
                if nkeys == 1
                else ["사람과 종목별로", "팀과 날짜별로", "각자 과목마다"]
            )
        )
    parts.append(rng.choice(flow.metrics[g[10]["op"]].split("|")))
    if g[11]["op"] == "leaders":
        parts.append("기준으로 공동 선두까지")
    if g[14]["op"] == "replace":
        parts.insert(0, "이전 기록을 수정해도")
    parts.append(rng.choice(["알려줘", "확인할래", "궁금해", "계산해 줘"]))
    return " ".join(filter(None, parts)), g


def checked(text, g, avoid):
    words = flow.tokens(text)
    if gen.norm(words) in avoid or not 0 < len(words) <= 48:
        return False
    if gen.held(gen.signature(g)) or not flow.allowed(g):
        return False
    for node in g:
        if node["op"] == "fixed":
            node["at"] = words.index(str(node["value"]))
    gen.check(g, words)
    return True


def target(g):
    return [{k: v for k, v in n.items() if k != "at"} for n in g]


def paired(avoid):
    pilot = json.loads((FLOW / "pilot.json").read_bytes())
    reviewed = json.loads((FLOW / "review.json").read_bytes())
    rng = random.Random(SEED)
    for r in reviewed["items"]:
        if not r["accepted"]:
            continue
        slot = pilot[r["graph"]]
        g = flow.record(slot["unit"], slot["op"], int(slot["scope"] == "group"))
        if not checked(r["text"], g, avoid):
            continue
        for _ in range(6):
            text, h = alternate(g, rng)
            if checked(text, h, avoid):
                yield "reviewed", (text, h), (r["text"], g)
    lex = json.loads((FLOW / "colloquial.json").read_bytes())
    seen = set()
    for text, g in varieties(random.Random(SEED + 1), lex, 20000):
        key = gen.norm(flow.tokens(text))
        if key in seen or not checked(text, g, avoid):
            continue
        other, h = alternate(g, rng)
        if not checked(other, h, avoid):
            continue
        seen.add(key)
        yield "variety", (other, h), (text, g)


def prepare(root, train, valid):
    root.mkdir(parents=True, exist_ok=False)
    avoid = gen.reserved() | {
        trainer.fingerprint(text) for text, _ in trainer.read(valid)
    }
    original = list(itertools.islice(trainer.read(train), COUNT))
    if len(original) != COUNT:
        raise ValueError("short corpus")
    examples = {s: original[:REPLAY] for s in STYLES}
    examples["repeat"] = original
    counts = Counter()
    for src, plain, natural in itertools.islice(paired(avoid), COUNT - REPLAY):
        if target(plain[1]) != target(natural[1]):
            raise ValueError("pair graph differs")
        examples["plain"].append(plain)
        examples["natural"].append(natural)
        counts[src] += 1
    summary = {"seed": SEED, "paired_new": counts, "shared": REPLAY, "styles": {}}
    for name, rows in examples.items():
        if len(rows) != COUNT:
            raise ValueError("short controlled set")
        random.Random(SEED + 2).shuffle(rows)
        file = root / (name + ".jsonl")
        unique = set()
        with file.open("x") as f:
            for text, g in rows:
                if not checked(text, g, avoid):
                    raise ValueError("blocked input")
                unique.add(gen.norm(flow.tokens(text)))
                row = {"text": text, "family": g[15]["op"], "graph": g}
                print(
                    json.dumps(row, ensure_ascii=False, separators=(",", ":")), file=f
                )
        summary["styles"][name] = {
            "sha256": trainer.sha256(file),
            "unique": len(unique),
        }
    (root / "manifest.json").write_text(json.dumps(summary, indent=2) + "\n")
    print(summary)


def tune(root, valid, checkpoint, style, out):
    net, meta = load_run(checkpoint, True)
    if meta["files"]["valid"] != trainer.sha256(valid) or meta["size"] != "228k":
        raise ValueError("Unexpected split or model")
    args = trainer.parse(
        [
            "--train",
            str(root / (style + ".jsonl")),
            "--valid",
            str(valid),
            "--out",
            str(out),
            "--size",
            "228k",
            "--rows",
            str(COUNT),
            "--steps",
            "384",
            "--seed",
            str(meta["seed"]),
            "--device",
            "cpu",
        ]
    )
    if (
        trainer.sha256(args.train)
        != json.loads((root / "manifest.json").read_bytes())["styles"][style]["sha256"]
    ):
        raise ValueError("Unrecognized data")
    trainer.train(args, init=(net, meta["checkpoint_sha256"]), peak_lr=0.001)


if __name__ == "__main__":
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument("folder", type=Path)
    p.add_argument("--valid", type=Path, required=True)
    p.add_argument("--train", type=Path)
    p.add_argument("--checkpoint", type=Path)
    p.add_argument("--style", choices=STYLES)
    p.add_argument("--out", type=Path)
    a = p.parse_args()
    if a.train:
        prepare(a.folder, a.train, a.valid)
    elif a.checkpoint and a.style and a.out:
        tune(a.folder, a.valid, a.checkpoint, a.style, a.out)
    else:
        p.error("Provide --train or --checkpoint, --style and --out")
