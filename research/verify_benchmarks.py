"""Check the Daero research archives on a clean checkout. Python 3.12 + Node 24.

No npm install, model download, inference, training, browser or account needed.
Checks are deliberately read-only. Use the linked study instructions for a new
browser replay or measurements on another machine.
"""

import argparse
import json
import os
import subprocess
import sys
from pathlib import Path

RESEARCH = Path(__file__).resolve().parent
ROOT = RESEARCH.parent
TWO = Path("research/comparison/six")
THREE = Path("research/comparison/transfer")
SCALE = Path("research/scale")
WIDTH = SCALE / "width"
PYTHON = sys.executable


def run(label, *args):
    env = {**os.environ, "PYTHONDONTWRITEBYTECODE": "1"}
    task = subprocess.run(args, cwd=ROOT, capture_output=True, check=False, env=env)
    if task.returncode:
        print(label, "failed", file=sys.stderr)
        sys.stderr.buffer.write(task.stdout + task.stderr)
        raise SystemExit(task.returncode)
    print("✓", label, flush=True)
    return task.stdout


def comparison():
    run(
        "336 primary and small-model answers, audits, README tables",
        PYTHON,
        TWO / "report.py",
        "--check",
    )
    run(
        "Two-input label sensitivity and time bounds", "node", TWO / "labels.mjs", "two"
    )
    run(
        "Paired three-input trials, observations and portability",
        PYTHON,
        THREE / "tables.py",
        "--check",
    )
    run(
        "Three-input label sensitivity and time bounds",
        "node",
        TWO / "labels.mjs",
        "three",
    )
    latency = TWO.parent / "latency"
    json_audit = TWO.parent / "json-audit"
    run(
        "JSON replay controls and both excluded outlines",
        "node",
        json_audit / "test.mjs",
    )
    run(
        "Untimed JSON replay observations",
        "node",
        json_audit / "inspect.mjs",
        "--check",
    )
    run(
        "All 27 gate exclusions across five formats",
        PYTHON,
        json_audit / "tables.py",
        "--check",
    )
    run(
        "Next-run order balance and group timer on the archived starts",
        PYTHON,
        TWO.parent / "replication/test_plan.py",
    )
    run("Missing-time and reversal controls", PYTHON, latency / "test_bounds.py")
    run(
        "336 generation times and bounds on first successful edits",
        PYTHON,
        latency / "tables.py",
        "--check",
    )
    run("First-edit curves in both languages", PYTHON, latency / "curve.py", "--check")
    run("Offline viewer data and license", PYTHON, TWO / "view/build.py", "--check")
    arithmetic = TWO.parent / "equivalence"
    run("Exact-arithmetic controls", PYTHON, arithmetic / "test_identity.py")
    run(
        "305 display expressions and 3,138 browser readings",
        PYTHON,
        arithmetic / "tables.py",
        "--check",
    )


def controls(folder, keys, judge):
    data = run(f"{folder.name} reference values", PYTHON, folder / keys, "--oracle")
    result = subprocess.run(
        ["node", folder / judge, "--controls"],
        cwd=ROOT,
        input=data,
        check=True,
        stdout=subprocess.PIPE,
    )
    if result.stdout != (ROOT / folder / "controls.json").read_bytes():
        raise ValueError(f"{folder.name} controls differ from the frozen references")
    print(f"✓ {folder.name} action and rejection controls", flush=True)


def records():
    projection = SCALE / "projection"
    controls(projection, "design.py", "judge.mjs")
    results = projection / "results"
    for name in ("published", "228k", "2m"):
        hooks = (
            [] if name == "published" else ["--import", "./research/scale/replay.mjs"]
        )
        cache = [] if not hooks else [results / (name + ".json.gz")]
        run(
            f"{name} original and projected decisions",
            "node",
            *hooks,
            projection / "run.mjs",
            "--check",
            name,
            results / (name + ".jsonl"),
            *cache,
        )
    run(
        "384 decisions, blind reading and rendered metrics",
        PYTHON,
        projection / "tables.py",
        "--check",
    )
    run("Flow lab embedded results", PYTHON, projection / "view/build.py", "--check")
    for name, keys, report in [
        ("factors", "prepare.py", "analyze.py"),
        ("local", "study.py", "report.py"),
    ]:
        folder = SCALE / name
        controls(folder, keys, "trial.mjs")
        run(
            f"{name} model outputs and JavaScript actions",
            "node",
            folder / "trial.mjs",
            "--check",
            folder / "results/first.jsonl",
        )
        run(
            f"{name} paired verdicts and elapsed time",
            PYTHON,
            folder / report,
            "--check",
        )
    local = SCALE / "local"
    run(
        "Controls for incomplete, altered or misordered evidence",
        PYTHON,
        local / "test_audit.py",
    )
    run(
        "160 independent readings, 640 decisions, 685 numbers and 80 demo timings",
        PYTHON,
        local / "audit.py",
    )
    run(
        "Records lab embedded weights and first answers",
        PYTHON,
        local / "view/build.py",
        "--check",
    )
    novelty = SCALE / "novelty"
    run("Training overlap controls", PYTHON, novelty / "test_overlap.py")
    run(
        "64 reference structures and 68 passes against 32,768 training rows",
        PYTHON,
        novelty / "inspect_cases.py",
        "--check",
    )
    run(
        "Program structure and text overlap tables",
        PYTHON,
        novelty / "summarize.py",
        "--check",
    )
    editing = SCALE / "editing"
    run(
        "State and numeric checks on edited records", PYTHON, editing / "test_report.py"
    )
    run(
        "245 passing apps after deletion, undo, reset and reuse",
        PYTHON,
        editing / "report.py",
        "--check",
    )


def scale():
    run(
        "Recording-task reference values and model shapes",
        PYTHON,
        WIDTH / "test_study.py",
    )
    run("Per-case classification controls", PYTHON, WIDTH / "test_cases.py")
    keys = run("Reference graphs", PYTHON, WIDTH / "study.py", "--oracle")
    control = subprocess.run(
        ["node", WIDTH / "score.mjs", "--oracle"],
        input=keys,
        cwd=ROOT,
        check=True,
        stdout=subprocess.PIPE,
    )
    if control.stdout != (ROOT / WIDTH / "controls.json").read_bytes():
        raise ValueError("Recording controls differ from locked reference")
    print("✓ 64 recording apps and 192 negative controls", flush=True)
    cpu = run(
        "Previous 228K training summary", PYTHON, WIDTH.parent / "summarize_cpu.py"
    )
    if json.loads(cpu) != json.loads(
        (ROOT / WIDTH.parent / "cpu/summary.json").read_bytes()
    ):
        raise ValueError("Previous CPU results do not match")
    if not (ROOT / SCALE / "gpu/pilot.json").is_file():
        raise FileNotFoundError("Missing four-condition GPU pilot")
    run(
        "CUDA validation and resource accounting",
        PYTHON,
        WIDTH.parent / "test_gpu_evidence.py",
    )
    run(
        "Model sizes, training logs, paired predictions and table counts",
        PYTHON,
        WIDTH / "tables.py",
        "--check",
    )
    files = sorted(
        p.relative_to(ROOT) for p in (ROOT / WIDTH / "predictions").glob("*.json.gz")
    )
    if not files:
        raise FileNotFoundError("Missing model predictions")
    summary = json.loads((ROOT / WIDTH / "summary.json").read_bytes())
    names = sorted(n for n, v in summary["models"].items() if v is not None)
    if [p.name for p in files] != [n + ".json.gz" for n in names]:
        raise ValueError("Check the prediction manifest")
    run(
        f"{len(files)} models on all 64 recording tasks with the JavaScript VM",
        "node",
        WIDTH / "score.mjs",
        "--replay",
        *files,
    )
    scores = ROOT / WIDTH / "logits"
    if sorted(f.name for f in scores.glob("*.json.gz")) != [p.name for p in files]:
        raise ValueError("Check the score manifest")
    run(
        f"{len(files)} models decoded from their original scores, declines and per-case reports",
        PYTHON,
        WIDTH / "cases.py",
        "--check",
    )
    run("10M process budget and terminal event", PYTHON, WIDTH / "test_attempt.py")
    run("Forward-pass timing samples", PYTHON, WIDTH / "timing.py", "--check")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--only", choices=("comparison", "records", "scale"))
    a = parser.parse_args()
    if not __debug__ or os.environ.get("PYTHONOPTIMIZE"):
        parser.error("Enable Python assertions")
    if a.only in (None, "comparison"):
        comparison()
    if a.only in (None, "scale"):
        scale()
    if a.only in (None, "records", "scale"):
        records()
    print("Archived results verified. No new measurements were made.")
