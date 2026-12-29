"""Lock a development-only comparison. No held-out data, test directory or audio needed."""

import argparse
import json
from pathlib import Path
from shutil import copyfile

from common import DATA, kept, read, sha, verify


def write(path, obj):
    path.write_text(json.dumps(obj, indent=2, ensure_ascii=False) + "\n")


def export(work, dest):
    def load(path):
        return json.loads((work / path).read_text())

    opts = load("configs.json")
    direct = max((o for o in opts if o["legacyExample"]), key=lambda o: o["rank"])
    (text,) = (o for o in opts if o["name"] == "lexical")
    both = max((o for o in opts if o.get("blend")), key=lambda o: o["rank"])
    assert both["acoustic"] == direct["name"]
    name = direct["base"]
    rows = kept() + [
        r
        for stem in ("grow", "contrast", "extension")
        for r in read(DATA / f"{stem}.jsonl")
    ]
    verify(rows, True)
    rows += read(DATA / "dev.jsonl")
    verify(rows)
    records = read(work / "decoded.jsonl")
    hashes = {r["id"]: r["hash"] for r in records}
    assert set(hashes) == {r["id"] for r in rows}
    assert len(set(hashes.values())) == len(records) == len(rows)
    audio = sha(json.dumps(hashes, sort_keys=True).encode())
    histories = {}
    for run in opts + load("ablations.json"):
        label = run["name"]
        if label.startswith("joint") or "+" in label:
            continue
        loc = "full/lexical" if label == "lexical" else label
        hist = load(loc + "/history.json")
        file = work / loc / ("lexical.npz" if label == "lexical" else "weights.npz")
        assert hist["sha256"] == sha(file.read_bytes()), loc
        if hist["train"] == 4976 and label != "lexical":
            assert hist["audio"] == audio, loc
        histories[label] = hist
    assert histories[name]["train"] == histories["lexical"]["train"] == 4976
    for guard in sorted({r["guard"] for r in opts if r.get("guard")}):
        hist = load(guard + "/history.json")
        assert hist["audio"] == audio
        assert hist["sha256"] == sha((work / guard / "guard.npz").read_bytes())
        histories[guard] = hist
    model = dest / "model"
    results = dest / "results"
    for folder in (model, results):
        folder.mkdir(exist_ok=True, parents=True)
    for source, target in ((name, "weights.npz"), ("full/lexical", "lexical.npz")):
        copyfile(work / source / target, model / target)
    if direct["add"]:
        extra = model / "extra"
        extra.mkdir(exist_ok=True)
        copyfile(work / direct["add"] / "weights.npz", extra / "weights.npz")
        write(extra / "history.json", histories[direct["add"]])
    if direct["guard"]:
        copyfile(work / direct["guard"] / "guard.npz", model / "guard.npz")
    write(model / "history.json", histories[name])
    write(
        model / "config.json",
        {
            "seed": histories[name]["seed"],
            "acoustic": direct["name"],
            "parameters": direct["parameters"],
            "add": direct["add"],
            "guard": histories[direct["guard"]]["sha256"] if direct["guard"] else None,
            "lexicalSHA256": histories["lexical"]["sha256"],
            "text": "lexical",
            "combination": both["name"],
            "staged": direct["policy"],
            "lexical": text["policy"],
            "joint": both["policy"],
            "blend": both["blend"],
        },
    )
    write(model / "hashes.json", sorted(hashes.values()))
    write(results / "training.json", histories)
    write(results / "selection.json", load("ablations.json") + opts)
    print(
        "selected",
        direct["name"],
        both["name"],
        "from",
        len(rows),
        "training + dev utterances",
    )


if __name__ == "__main__":
    p = argparse.ArgumentParser()
    p.add_argument("folder", type=Path)
    p.add_argument("dest", type=Path, help="Write model/ and results/ here")
    a = p.parse_args()
    export(a.folder, a.dest)
