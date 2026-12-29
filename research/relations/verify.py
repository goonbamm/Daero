"""Check the fixed archives and score saved evidence offline. Never call the field planner."""

import argparse
import gzip
import hashlib
import json
import subprocess
import sys
import tempfile
import zipfile
from pathlib import Path

HERE = Path(__file__).resolve().parent
ROOT = HERE.parents[1]
RESULTS = HERE / "results"
FIELD = HERE / "field/data"
ARTIFACTS = {
    "release": (
        ROOT / "demo/Daero.zip",
        "Daero.html",
        "0bc96d0e85b3bf6c96e2a221b461ff9c203668babdaa4c8ce9f864fdb846830a",
    ),
    "guarded": (
        ROOT / "research/flow/guarded/Daero-guarded.zip",
        "Daero-guarded.html",
        "d9be1fc4f50775b4e4cccb8f34bf7ee23dc41ceb692a263b61d0628f6342bcb9",
    ),
    "lab": (
        HERE / "demo/Daero-relations-lab.zip",
        "Daero-relations-lab.html",
        "cbd7669dfccdb882053aa0bb02c10db5f40e5159f9728da4b68e008f186bf09b",
    ),
}


def sha(b):
    return hashlib.sha256(b).hexdigest()


def unpack_bytes(file):
    content = file.read_bytes()
    return gzip.decompress(content) if file.suffix == ".gz" else content


def read(file):
    return json.loads(unpack_bytes(file))


def check_equal(title, actual, expected):
    if actual != expected:
        raise ValueError(f"Mismatch in {title}")


def node(script, *args):
    return subprocess.check_output(["node", HERE / script, *args], cwd=ROOT)


def compare(script, file, *args, ignore=()):
    actual = json.loads(node(script, *args))
    expected = read(file)
    for field in ignore:
        del actual[field], expected[field]
    check_equal(script, actual, expected)


def write(path, content):
    with path.open("xb") as stream:
        stream.write(content)
    return path


def prepare(directory):
    directory.mkdir(parents=True, exist_ok=True)
    files = {}
    for arm, (file, name, digest) in ARTIFACTS.items():
        with zipfile.ZipFile(file) as z:
            check_equal(arm, z.namelist(), [name])
            content = z.read(name)
            check_equal(arm, sha(content), digest)
            target = "Daero-relations-lab.html" if arm == "lab" else arm + ".html"
            files[arm] = write(directory / target, content)
    write(directory / "dev.json", node("ui/evidence.mjs", "--prompts"))
    return files


def models(directory):
    cpu = 0
    outputs = read(RESULTS / "reference.json.gz")
    for base, filename in [
        (RESULTS, "initial-models.zip"),
        (RESULTS / "aligned", "models.zip"),
    ]:
        folder = directory / filename.removesuffix(".zip")
        folder.mkdir()
        with zipfile.ZipFile(base / filename) as archive:
            names = []
            for n in [1024, 8192]:
                fit = read(base / f"fit-{n}.json")
                write(folder / f"fit-{n}.json", (base / f"fit-{n}.json").read_bytes())
                cpu += fit["cpuSeconds"]
                assert len(fit["runs"]) == 6
                for run in fit["runs"]:
                    name = "{kind}-{n}-{seed}.json".format_map(run)
                    data = archive.read(name)
                    check_equal(name, sha(data), run["modelSha256"])
                    check_equal(name, len(data), run["jsonBytes"])
                    write(folder / name, data)
                    scores = outputs.pop(sha(data))
                    assert len(scores) == 256
                    write(
                        folder / name.replace(".json", ".test.json"),
                        json.dumps(scores).encode(),
                    )
                    names.append(name)
            assert len(set(names)) == 12
            check_equal(filename, sorted(archive.namelist()), sorted(names))
    assert not outputs
    chosen = (directory / "models/cp-8192-404.json").read_bytes()
    check_equal("selector", chosen, (HERE / "model/selector.json").read_bytes())
    check_equal(
        "selector hash",
        sha(chosen),
        "2de30fd88e656bc9a62c7a2813e2f27b162a40c63eab57a9587bad175ba5d964",
    )
    times = read(RESULTS / "cpu.json")
    assert times["ceiling"] == 1800
    elapsed = 0
    expected = [
        s + "fit-" + n + ".json" for s in ["", "aligned/"] for n in ["1024", "8192"]
    ]
    check_equal("time logs", [t["file"] for t in times["processes"]], expected)
    for t in times["processes"]:
        check_equal(t["file"], sha(t["timeLog"].encode()), t["clockSha256"])
        tokens = t["timeLog"].split()
        clock = dict(zip(tokens[::2], map(float, tokens[1::2]), strict=True))
        check_equal(t["file"], clock, t["processClock"])
        total = clock["user"] + clock["sys"]
        assert total >= read(RESULTS / t["file"])["cpuSeconds"]
        elapsed += total
    assert 0 < cpu <= elapsed <= times["ceiling"]
    print(
        f"24 model fingerprints, selected model, training CPU {cpu:.3f}s in script, {elapsed:.3f}s for whole processes"
    )
    return directory / "models"


def development(directory, full):
    compare(
        "regression/check.mjs",
        HERE / "regression/result.json",
        ignore=("node", "chromiumVersion"),
    )
    for test in [
        "regression/scope",
        "novelty/check",
        "ui/report",
        "speech/checks",
        "field/behavior",
        "field/grade",
    ]:
        node(test + ".test.mjs")
    for name in ["challenger", "public", "operations", "prefix"]:
        compare("checks/" + name + ".mjs", RESULTS / (name + ".json"))
    compare("checks/extended.mjs", RESULTS / "extended.json", directory / "models")
    compare("field/familiar.mjs", RESULTS / "familiar.json")
    assert read(RESULTS / "extended.json")["eligible"]
    if full:
        for n in ["1024", "8192"]:
            original = directory / "initial-models"
            compare(
                "checks/trial.mjs",
                RESULTS / f"trial-{n}.json",
                original,
                n,
                "--original",
            )
            compare(
                "checks/trial.mjs",
                RESULTS / f"trial-strict-{n}.json",
                original,
                n,
                "--minimal",
            )
            compare(
                "checks/trial.mjs",
                RESULTS / "aligned" / f"trial-{n}.json",
                directory / "models",
                n,
                "--typed",
                "--minimal",
            )
        for source, target in [("reuse", "cache"), ("deferred", "deferred")]:
            compare("checks/" + source + ".mjs", RESULTS / (target + ".json"))
        for n in [1024, 8192]:
            node("training/verify.mjs", directory, str(n))
            for suffix in [".json", ".shapes.json"]:
                file = "proof-" + str(n) + suffix
                a, b = read(directory / file), read(RESULTS / file)
                if suffix == ".json":
                    del a["verificationCpuSec"], b["verificationCpuSec"]
                check_equal(file, a, b)
            for mode, args in [("initial-models", []), ("models", ["--align"])]:
                node("training/pack.mjs", directory, str(n), directory / mode, *args)
                feature = directory / mode / f"features-{n}.json.gz"
                expected = read(directory / mode / f"fit-{n}.json")["features"]
                check_equal(
                    "verified training input", sha(unpack_bytes(feature)), expected
                )
        compare(
            "novelty/exposure.mjs",
            RESULTS / "exposure.json",
            directory / "proof-8192.jsonl.gz",
        )
    print(
        "Development actions, counterexamples, novelty, grading and selection checks passed"
    )


def speech(directory):
    for arm in ["release", "guarded"]:
        base = RESULTS / "speech"
        trace = write(
            directory / (arm + "-voice.jsonl"), unpack_bytes(base / (arm + ".jsonl.gz"))
        )
        file = base / (arm + ".summary.json")
        compare("speech/score.mjs", file, trace, ignore=("wavsVerified",))
        saved = read(file)
        check_equal(
            "voice builds", saved["html"], [ARTIFACTS[k][2] for k in [arm, "lab"]]
        )
        assert saved["synthetic"] and not saved["smoke"]
        assert saved["stream"]["candidate"]["total"] == 8
        print(
            arm,
            "synthetic 250 ms",
            *[saved["stream"][k]["correct250"] for k in ["control", "candidate"]],
        )


def check_meta(meta, control):
    for script, value in meta["scripts"].items():
        check_equal(script, sha((HERE / "ui" / script).read_bytes()), value)
    if control:
        check_equal("control", meta["control"]["sha256"], ARTIFACTS[control][2])
    check_equal("candidate", meta["candidate"]["sha256"], ARTIFACTS["lab"][2])


def browser(directory):
    base = RESULTS / "browser"
    demo = read(base / "demo.json")
    isolate = read(base / "isolate.json.gz")
    probes = read(base / "probes.json.gz")
    for meta, arm in [(demo, "release"), (probes, "guarded"), (isolate, None)]:
        check_meta(meta, arm)
    assert demo["pass"] and len(demo["rows"]) == 3
    for row in demo["rows"]:
        assert len(row["examples"]) == 6 and all(v["pass"] for v in row["examples"])
    assert (
        probes["pass"]
        and len(probes["rows"]) == 18
        and all(r["pass"] for r in probes["rows"])
    )
    scope = [r for r in isolate["trials"] if r["arm"] == "candidate"]
    assert len(scope) == 3 and all(row["pass"] for row in scope)
    actions = base / "action.jsonl.gz"
    report = base / "action.json"
    compare("ui/action-report.mjs", report, actions)
    meta = json.loads(unpack_bytes(actions).splitlines()[0])
    for script, value in meta["scripts"].items():
        check_equal(script, sha((HERE / "ui" / script).read_bytes()), value)
    scored = read(report)
    assert not scored["smoke"]
    for arm in ["release", "guarded", "lab"]:
        check_equal(arm, meta[arm]["sha256"], ARTIFACTS[arm][2])
        assert scored[arm]["total"] == 16
        print(arm, "first action and undo", scored[arm]["success"], "/ 16")
    for arm in ["release", "guarded"]:
        trace = base / (arm + ".jsonl.gz")
        raw = write(directory / (arm + ".jsonl"), unpack_bytes(trace))
        summary = base / (arm + ".summary.json")
        evidence = base / (arm + ".evidence.json")
        compare("ui/report.mjs", summary, raw)
        compare("ui/evidence.mjs", evidence, trace)
        compare("ui/stability.mjs", base / (arm + ".stability.json"), trace)
        stats = read(summary)
        check_meta(stats, arm)
        check_equal("input", stats["goals"], sha((directory / "dev.json").read_bytes()))
        assert (
            stats["count"],
            stats["repeats"],
            stats["types"],
            stats["attempts"],
        ) == (16, 2, 40, 384)
        print(
            arm,
            "384 visits, timing",
            stats["timingPassed"],
            "layout",
            read(evidence)["layoutPassed"],
        )


def field(directory, files):
    # Check the pre-inference, pre-review and first-score manifests.
    # These checks re-read the evidence and do not run a planner on the goals.
    manifests = {
        "register": "d6c085643af8b98fbff437ade7d3338b3f166ae20ccf0bb8c9a157febeb0e327",
        "first": "2e76d070256b5030cce40e937510d7a4a5b5b06918f4689285537ace1573dc0b",
        "verdict": "45a1566968a8623fd7db6a271ddf540279f999d1c5d1d51368cecb82e5df02f9",
    }
    for name, expected in manifests.items():
        raw = (FIELD / (name + ".sha256")).read_bytes()
        check_equal(name, sha(raw), expected)
        for line in raw.decode().splitlines():
            digest, filename = line.split("  ")
            check_equal(filename, sha((FIELD / filename).read_bytes()), digest)
    regenerated = directory / "authors"
    regenerated.mkdir()
    node("field/seal.mjs", FIELD, regenerated)
    for filename in (
        "authors.sha256.json",
        "goals.json",
        "requests.json",
        "overlap.json",
    ):
        check_equal(
            filename,
            (regenerated / filename).read_bytes(),
            (FIELD / filename).read_bytes(),
        )

    def receipt(name):
        return (FIELD / (name + ".sha256")).read_text().strip()

    trace = write(directory / "trace.jsonl", unpack_bytes(FIELD / "trace.jsonl.gz"))
    captured = json.loads(
        node(
            "field/capture.mjs",
            "--verify",
            *files.values(),
            FIELD / "requests.json",
            FIELD / "order.json",
            receipt("order"),
            trace,
            receipt("trace"),
        )
    )
    assert captured["attempts"] == 192
    compare("field/grade.mjs", FIELD / "score.json", FIELD)
    check_equal(
        "per-goal table",
        node("field/report.mjs"),
        (FIELD.parent / "TABLES.md").read_bytes(),
    )
    subprocess.run(
        [sys.executable, "-B", HERE / "field/audit.py", FIELD], cwd=ROOT, check=True
    )
    print(
        "Replayed 192 sealed responses and the grading record. Research gate",
        read(FIELD / "score.json")["gate"]["passed"],
    )


def diagnosis(full):
    """Check post hoc controls separately. No new inference on the 64 prompts."""
    base = HERE / "diagnosis"
    manual = base / "represent"
    for case in ["pilot", "paired"]:
        compare(
            "diagnosis/paired.mjs",
            base / f"{case}.json",
            "report",
            base / f"{case}.jsonl.gz",
        )
    for case in ["prime-pilot", "prime"]:
        compare(
            "diagnosis/prime.mjs",
            base / f"{case}.json",
            "report",
            base / f"{case}.jsonl.gz",
        )
    compare(
        "diagnosis/thread-report.mjs", base / "thread.json", base / "thread.jsonl.gz"
    )
    compare("diagnosis/rescue.mjs", base / "rescue.json", "check")
    compare("diagnosis/gaps.mjs", base / "gaps.json")
    compare("diagnosis/operations.mjs", base / "operations.json")
    print(node("diagnosis/frames-ui.mjs", "check").decode().strip())
    compare("diagnosis/represent/check.mjs", manual / "summary.json", "check")
    reference = read(FIELD / "render.json")
    for file in [
        base / "restored.json",
        manual / "render.json.gz",
        manual / "details.json",
    ]:
        output = read(file)
        for key in ["js", "css", "browser"]:
            check_equal(f"{file.name} {key}", output[key], reference[key])
    details = read(manual / "details.json")
    assert details["A10"]["choices"] == 3 and details["B08"]["copiedOne"]
    assert [r["width"] for r in details["B06"]] == [360, 390, 1280]
    for item in details["B06"]:
        assert len(item["readings"]) == 2
        assert all(
            r["within"] and r["px"] >= 26 and r["px"] > r["labelPx"]
            for r in item["readings"]
        )
    if full:
        compare("diagnosis/frames.mjs", base / "frames.json")
        compare("diagnosis/fragments.mjs", base / "fragments.json")
        compare("diagnosis/edges.mjs", base / "edge-errors.json", "--exceptions")
        audit = subprocess.check_output(
            [sys.executable, "-B", base / "scoped.py"], cwd=ROOT
        )
        check_equal(
            "paired graph validation", json.loads(audit), read(base / "edges.json.gz")
        )
        compare("diagnosis/represent/sweep.mjs", manual / "sweep.json")
        subprocess.run(
            [sys.executable, "-B", base / "compare/pack.py"], cwd=ROOT, check=True
        )
    print("Verified separate post-score diagnostics and 36 manual programs.")


def main():
    if not __debug__:
        raise RuntimeError("Run with Python assertions enabled")
    cli = argparse.ArgumentParser(description=__doc__)
    cli.add_argument(
        "--full",
        action="store_true",
        help="Also regenerate training proofs and run differential tests. No fitting.",
    )
    cli.add_argument(
        "--extract",
        type=Path,
        help="Only verify and write the three HTMLs and development prompts to a new location",
    )
    args = cli.parse_args()
    if args.extract:
        prepare(args.extract)
        return
    if (HERE / "field/frozen.json").is_file():
        subprocess.run(
            [sys.executable, "-B", HERE / "field/freeze.py"], cwd=ROOT, check=True
        )
    with tempfile.TemporaryDirectory() as tmp:
        directory = Path(tmp)
        files = prepare(directory)
        models(directory)
        development(directory, args.full)
        speech(directory)
        browser(directory)
        if (FIELD / "score.json").is_file():
            field(directory, files)
            diagnosis(args.full)
        elif FIELD.exists():
            print("Field evaluation pending. No score to verify yet.")


if __name__ == "__main__":
    main()
