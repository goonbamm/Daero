"""Check the new requests offline, before generation, from the repository root.

Prepare the uncompressed data and extra files as in research/scale/cpu/README.md.
Run python3 research/comparison/six/overlap.py --data BASE --extra EXTRA --goals
GOALS.json, where GOALS.json is an array of {id, text, ...}. Use the historical
fixtures from 37a98ba. No weights, training, Git history or network are required.

File hashes cover the original bytes. Generated and fixture prompt hashes cover
ordered UTF-8 JSON strings, one per line, including repeated exposures. Matches
list the new goal IDs. The embedded example search is a separate, conservative
substring check. Neither check detects paraphrases or audits Qwen pretraining.
"""

import argparse
import hashlib
import json
import sys
from collections import defaultdict
from itertools import chain
from pathlib import Path

RESEARCH = Path(__file__).resolve().parents[2]
ROOT = RESEARCH.parent
sys.path.insert(0, str(RESEARCH / "scale"))
import generate as gen
from augment import augment  # generate imports Flow and sets the module path

MODES = ("exact", "normalized", "compact")


def compact(text):
    """Ignore all whitespace, even within words, then join masked Flow tokens."""
    words = gen.flow.tokens("".join(text.split()))
    return "".join("#" if w[0].isdigit() else w for w in words)


def keys(text):
    if not isinstance(text, str):
        raise TypeError("Expected request text")
    words = gen.flow.tokens(text)
    if not words:
        raise ValueError("Request has no Flow tokens")
    return text, gen.norm(words), compact(text)


class Goals:
    """Index only the queries. Each reference split is consumed once."""

    def __init__(self, rows):
        if not isinstance(rows, list) or not rows:
            raise ValueError("Expected a nonempty array of goals")
        self.ids = []
        self.index = {mode: defaultdict(list) for mode in MODES}
        for row in rows:
            if not isinstance(row, dict) or "id" not in row or "text" not in row:
                raise ValueError("Each goal must have id and text")
            goal_id = row["id"]
            if type(goal_id) not in (str, int) or not str(goal_id).strip():
                raise ValueError("Invalid goal ID")
            if goal_id in self.ids:
                raise ValueError(f"Duplicate goal ID: {goal_id}")
            self.ids.append(goal_id)
            for mode, key in zip(MODES, keys(row["text"])):
                self.index[mode][key].append(goal_id)

    def summary(self):
        return {
            "rows": len(self.ids),
            "unique": {k: len(v) for k, v in self.index.items()},
            "duplicates": {
                k: [ids for ids in v.values() if len(ids) > 1]
                for k, v in self.index.items()
            },
        }

    def scan(self, rows, *, jsonl=False):
        digest = hashlib.sha256()
        hits = {mode: set() for mode in MODES}
        count = 0
        for count, row in enumerate(rows, 1):
            if jsonl:
                digest.update(row)
                text = json.loads(row)["text"]
            else:
                text = row
                digest.update((json.dumps(text, ensure_ascii=False) + "\n").encode())
            for mode, key in zip(MODES, keys(text)):
                hits[mode].update(self.index[mode].get(key, ()))
        if not count:
            raise ValueError("Empty reference split")
        return {
            "rows": count,
            "sha256": digest.hexdigest(),
            "matches": {
                k: [i for i in self.ids if i in ids] for k, ids in hits.items() if ids
            },
        }


def read(name):
    return json.loads((RESEARCH / name).read_bytes())


def fixtures(*names):
    for name in names:
        for row in read(name):
            yield row["text"]


def pilots():
    for name in ("comparison/pilot.json", "comparison/pilot7.json"):
        pilot = read(name)
        yield from (row["text"] for row in pilot["goals"])
        yield pilot["example"]


def other_requests():
    paths = [
        RESEARCH / "conversation/goals.jsonl",
        RESEARCH / "fields/goals.jsonl",
        RESEARCH / "meaning/goals.jsonl",
        RESEARCH / "voice/prompts.jsonl",
        RESEARCH / "voice/validation-prompts.jsonl",
    ]
    for folder in (
        "generation",
        "goals",
        "purpose",
        "purpose/corpus",
        "questions",
        "sprint",
        "unseen/cases",
        "unseen/cases2",
        "unseen/cases3",
    ):
        paths.extend(sorted((RESEARCH / folder).glob("*.jsonl")))
    for path in paths:
        with path.open("rb") as f:
            for line in f:
                row = json.loads(line)
                yield row["request"] if "request" in row else row["text"]


def references():
    # Match the published train/dev recipe in research/flow/overlap.py.
    public = chain(gen.flow.training("teacher", 20480, 403), augment(12288, 803))
    dev = chain(gen.flow.stream(384, 772), augment(384, 772))
    dev_cases = fixtures(
        "flow/reading.json",
        "flow/pilot.json",
        "flow/contrast.json",
        "wiring/open.json",
        "wiring/targeted.json",
    )
    yield "public_flow_train", (s for s, _ in public), 32768
    yield "public_flow_dev", chain((s for s, _ in dev), dev_cases), 896
    reviewed = read("flow/review.json")["items"]
    yield "flow_teacher_review", (r["text"] for r in reviewed), 128
    yield "flow_tests", fixtures("flow/open.json", "flow/targeted.json"), 48
    yield "scale_fresh", fixtures("scale/cpu/fresh.json"), 64
    yield "comparison_pilots_and_examples", pilots(), 11
    earlier = fixtures(
        "decomposition/open.json",
        "decomposition/held.json",
        "tiny/goals.json",
        "transformer/goals.json",
        "transformer/short.json",
        "transformer/control-goals.json",
    )
    yield "earlier_tests", earlier, 108
    yield "earlier_jsonl_requests", other_requests(), 1116


def embedded(goals):
    """Hash relative filename + NUL + binary file digest, in filename order."""
    patterns = (
        "examples/*.js",
        "examples/*.mjs",
        "examples/model/*.txt",
        "tests/*.js",
        "research/goals/*.txt",
        "research/*/*.test.mjs",
        "public/app.js",
        "public/recipes.js",
        "public/utterances.js",
        "public/validation.js",
        "public/traces.js",
    )
    paths = sorted(p for pattern in patterns for p in ROOT.glob(pattern))
    digest = hashlib.sha256()
    matches = {}
    for path in paths:
        name = path.relative_to(ROOT).as_posix()
        raw = path.read_bytes()
        digest.update(name.encode() + b"\0" + hashlib.sha256(raw).digest())
        body = compact(raw.decode())
        hits = []
        for key, ids in goals.index["compact"].items():
            if key in body:
                hits.extend(ids)
        if hits:
            matches[name] = hits
    return {
        "files": len(paths),
        "sha256": digest.hexdigest(),
        "compact_substrings": matches,
    }


def audit(path, data, extra):
    raw = path.read_bytes()
    goals = Goals(json.loads(raw))
    result = {"goals": {**goals.summary(), "sha256": hashlib.sha256(raw).hexdigest()}}
    sources = result["sources"] = {}
    expected = read("scale/cpu/fresh-audit.json")["corpus"]
    for name in ("train", "valid", "plain", "natural", "repeat"):
        folder = data if name in ("train", "valid") else extra
        with (folder / (name + ".jsonl")).open("rb") as f:
            report = goals.scan(f, jsonl=True)
        if any(report[k] != expected[name][k] for k in ("rows", "sha256")):
            raise ValueError(f"{name} does not match the archived scale corpus")
        sources[name] = report
    for name, texts, size in references():
        report = goals.scan(texts)
        if report["rows"] != size:
            raise ValueError(f"Unexpected row count for {name}: {report['rows']}")
        sources[name] = report
    result["embedded"] = embedded(goals)
    return result


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--data", type=Path, required=True)
    parser.add_argument("--extra", type=Path, required=True)
    parser.add_argument("--goals", type=Path, required=True)
    args = parser.parse_args()
    report = audit(args.goals, args.data, args.extra)
    print(json.dumps(report, ensure_ascii=False, indent=2))
