"""Seal the inference, controls, grading rules and the completed development evidence."""

import argparse
import gzip
import hashlib
import json
from pathlib import Path
from zipfile import ZipFile

HERE = Path(__file__).resolve().parent
LAB = HERE.parent
ROOT = LAB.parents[1]
RESULTS = LAB / "results"


def data(path):
    raw = (RESULTS / path).read_bytes()
    return json.loads(gzip.decompress(raw) if path.endswith(".gz") else raw)


def sha(raw):
    return hashlib.sha256(raw).hexdigest()


def source_files():
    includes = [
        ROOT / "package.json",
        ROOT / "package-lock.json",
        ROOT / "scripts/build.js",
        ROOT / "research/flow/frame/guarded.patch",
        ROOT / "research/scale/decision/check.mjs",
        ROOT / "research/scale/decision/probes.mjs",
        *(
            ROOT / "research/scale" / path
            for path in [
                "cpu/weights.zip",
                "width/weights/2m.json.gz",
                "width/2m/packed.json",
                "width/infer.py",
                "width/score.mjs",
                "train_scale.py",
                "evaluate.py",
                "replay.mjs",
                "local/record.mjs",
                "local/load.mjs",
                "local/positions.js",
                "local/model/aligned.json.gz",
                "local/model/training.json",
                "local/local-phrases.json",
                "factors/reader.js",
                "factors/load.mjs",
                "factors/model/plus.json.gz",
                "factors/model/training.json",
            ]
        ),
        ROOT / "research/flow/fit.py",
        ROOT / "research/flow/parity.py",
        ROOT / "research/scale/generate.py",
        *(
            ROOT / "research" / name
            for name in [
                "flow/open.json",
                "flow/contrast.json",
                "flow/targeted.json",
                "scale/cpu/fresh.json",
                "scale/width/goals.json",
                "scale/factors/goals.json",
                "scale/projection/goals.json",
                "scale/local/goals.json",
                "comparison/six/goals.json",
                "comparison/transfer/goals.json",
            ]
        ),
        ROOT / "research/comparison/six/overlap.py",
        ROOT / "research/scale/cpu/fresh-audit.json",
        LAB / "PROTOCOL.ko.md",
        LAB / "training/EXTENSION.ko.md",
        HERE / "PROTOCOL.ko.md",
        LAB / "ui/README.md",
        LAB / "speech/README.md",
        LAB / "novelty/README.md",
        *LAB.glob("*.js"),
        LAB / "build.py",
        LAB / "examples.json",
        LAB / "shell.css",
        LAB / "model/selector.json",
    ]
    for folder in [
        "dev",
        "checks",
        "training",
        "novelty",
        "field",
        "regression",
        "ui",
        "speech",
    ]:
        for file in (LAB / folder).iterdir():
            if (
                file.is_file()
                and file.suffix in {".mjs", ".js", ".py", ".json", ".jsonl"}
                and file.name != "frozen.json"
            ):
                includes.append(file)
    for path in [ROOT / "public", RESULTS]:
        includes.extend(p for p in path.rglob("*") if p.is_file() and p.suffix != ".md")
    return sorted(set(includes))


def seal():
    paths = source_files()
    html = {}
    for name, zipfile in [
        ("release", ROOT / "demo/Daero.zip"),
        ("guarded", ROOT / "research/flow/guarded/Daero-guarded.zip"),
        ("lab", LAB / "demo/Daero-relations-lab.zip"),
    ]:
        with ZipFile(zipfile) as pack:
            [member] = pack.namelist()
            html[name] = sha(pack.read(member))
    trial = data("aligned/trial-8192.json")["gate"]["cp"]
    total = sum(
        t["processClock"]["user"] + t["processClock"]["sys"]
        for t in data("cpu.json")["processes"]
    )
    reg = json.loads((LAB / "regression/result.json").read_bytes())
    fixed = data("extended.json")
    gates = {
        "trainingBudget": total <= 1800,
        "manual": len(reg["cases"]) == reg["mutations"] == 16
        and bool(reg["chromiumVersion"]),
        "candidates": data("rule-typed.json")["summary"]["recall4"] >= 48,
        "rank": trial["passed"] and trial["chosenSeed"] == 404,
        "expanded": fixed["eligible"]
        and fixed["recall"] >= 48
        and not any(fixed["outside"]),
        "parity": data("prefix.json")["equal"] and data("deferred.json")["pass"],
        "examples": data("browser/demo.json")["pass"],
        "editing": data("browser/probes.json.gz")["pass"],
    }
    scope = [
        x for x in data("browser/isolate.json.gz")["trials"] if x["arm"] == "candidate"
    ]
    gates["isolation"] = len(scope) == 3 and all(x["pass"] for x in scope)
    for arm in ("release", "guarded"):
        ui = data("browser/" + arm + ".summary.json")
        evidence = data("browser/" + arm + ".evidence.json")
        voice = data("speech/" + arm + ".summary.json")
        assert (
            ui["candidate"]["sha256"] == html["lab"]
            and ui["control"]["sha256"] == html[arm]
        )
        assert voice["html"] == [html[arm], html["lab"]]
        gates[arm + "Timing"] = ui["timingPassed"] and ui["attempts"] == 384
        gates[arm + "Layout"] = evidence["layoutPassed"]
        stream = voice["stream"]
        gates[arm + "Speech"] = stream["candidate"]["total"] == 8 and stream[
            "candidate"
        ]["correct250"] >= max(1, stream["control"]["correct250"])
    return {
        "html": html,
        "trainingProcessSeconds": round(total, 3),
        "developmentGates": gates,
        "passed": all(gates.values()),
        "files": {p.relative_to(ROOT).as_posix(): sha(p.read_bytes()) for p in paths},
    }


def verify():
    snapshot = json.loads((HERE / "frozen.json").read_bytes())
    # Only the sealed paths matter when verifying a historical evaluation.
    # Later analysis scripts may be added without rewriting the locked list.
    for name, expected in snapshot["files"].items():
        if sha((ROOT / name).read_bytes()) != expected:
            raise ValueError("Changed sealed file " + name)
    current = seal()
    for key in ["html", "trainingProcessSeconds", "developmentGates", "passed"]:
        if current[key] != snapshot[key]:
            raise ValueError("Seal mismatch in " + key)
    print(
        len(snapshot["files"]),
        "locked source/data hashes, development gate",
        snapshot["passed"],
    )
    return snapshot["passed"]


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--create", action="store_true")
    if parser.parse_args().create:
        record = seal()
        if not record["passed"]:
            raise ValueError("Not eligible to open the field evaluation")
        with (HERE / "frozen.json").open("x") as f:
            json.dump(record, f, indent=2)
            f.write("\n")
    verify()
