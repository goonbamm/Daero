"""Compare locked request-only files to the available development and prior sets.

Counts refer to utterances, not families. The older parallel export provides
only truncated SHA-256 hashes of the unnormalized UTF-8 texts. No reference
answers or model predictions are needed for new requests.
"""
from argparse import ArgumentParser
from hashlib import sha256
import json
from pathlib import Path
import re
from unicodedata import normalize


def norm(text):
    return re.sub(r"[\W_]+", "", normalize("NFKC", text).lower())


def rows(path):
    with path.open(encoding="utf-8") as stream:
        for line in stream:
            yield json.loads(line)


def check(args):
    research = Path(__file__).resolve().parent.parent
    known = [
        research/"entity/goals.jsonl",
        *(research/"dynamics/results/prompts").glob("*-requests.jsonl"),
        *(research/"nodes/results/prompts").glob("*-requests.jsonl"),
        *(research/"edges/results/prompts").glob("*-requests.jsonl"),
        *(research/"graph/results/prompts").glob("*-requests.jsonl"),
        *(research/"contrast/results/prompts").glob("*-requests.jsonl"),
        args.dev / "requests.jsonl",
        args.training,
        args.compose_train,
        args.compose_dev,
        research / "execute/dev.jsonl",
        research / "semantic/variety.jsonl",
        research / "semantic/actions.jsonl",
        research / "compose/results/held.jsonl",
        *(research / method / "results/blind/requests.jsonl"
          for method in ("parallel", "execute")),
        *(research / method / "results" / split / "requests.jsonl"
          for method in ("guard", "semantic", "compose")
          for split in ("free", "records")),
    ]
    previous = {}
    count = 0
    for path in known:
        for i, item in enumerate(rows(path), 1):
            previous.setdefault(norm(item["text"]), f"{path.name} line {i}")
            count += 1
    hashes = {item["id"] for item in rows(args.parallel)}
    if not hashes or any(not re.fullmatch(r"[a-f0-9]{20}", h) for h in hashes):
        raise ValueError("Expected parallel/export.mjs UTF-8 text digests")
    families = {}
    utterances = set()
    for path in (args.probe_train, args.probe_dev):
        for item in rows(path):
            origin = f"{path.name} family {item['id']}"
            if item["id"] in families or len(item["texts"]) != 4:
                raise ValueError(f"Expected four utterances per unique family: {origin}")
            families[item["id"]] = path.name
            for text in item["texts"]:
                key = norm(text)
                if not key or key in utterances:
                    raise ValueError(f"Empty or repeated normalized family text: {origin}")
                utterances.add(key)
                previous.setdefault(key, origin)
                count += 1
    import sys
    sys.path.insert(0,str(research/"contrast"))
    from data import pairs
    from review_data import examples
    a=[s for pair in pairs() for s,_ in pair]
    b=[s for s,_ in examples()]
    assert not set(map(norm,a)) & set(map(norm,b))
    for t in a+b:
        previous.setdefault(norm(t),"model training")
        count+=1
    for path in sorted((research/"probe/results/prompts").glob("*-requests.jsonl")):
        for item in rows(path):
            previous.setdefault(norm(item["text"]),"previous blind")
            count+=1
    print(len(families), "probe families,", len(utterances), "probe utterances")
    print(count, "known examples,", len(previous), "unique normalized texts,",
          len(hashes), "parallel digests")
    for path in args.requests:
        ids = set()
        for item in rows(path):
            origin = f"{path.name} request {item['id']}"
            key = norm(item["text"])
            if not key or item["id"] in ids:
                raise ValueError(f"Empty normalized text or repeated ID: {origin}")
            if key in previous:
                raise ValueError(f"Normalized duplicate: {origin} and {previous[key]}")
            if sha256(item["text"].encode()).hexdigest()[:20] in hashes:
                raise ValueError(f"Exact duplicate of parallel text: {origin}")
            previous[key] = origin
            ids.add(item["id"])
        if not ids:
            raise ValueError(f"No requests in {path.name}")
        print(path.name, len(ids), "new")


if __name__ == "__main__":
    parser = ArgumentParser(description=__doc__)
    for name in ("dev", "parallel", "training", "compose_train", "compose_dev",
                 "probe_train", "probe_dev"):
        parser.add_argument(name, type=Path)
    parser.add_argument("requests", nargs="+", type=Path)
    check(parser.parse_args())
