# Reproduce the two fixed checks

Use the repository root, Python 3.12, NumPy, ONNX Runtime and [the existing CPU speech setup](../../REPRODUCE.md#microphone). No GPU, model fitting or new data is needed. To inspect the decision, open [the plan](PLAN.ko.md). The scorecard uses development data, including previous test outcomes. It cannot promote a model on its own.

1. Follow the [development cache recipe](../scope/REPRODUCE.md#score-all-settings) through `retired.py` and `archive.py`. Keep `M`, `W` and `R` for the model folder, feature root and the directory with `second` and `third`. `W` also contains the original and shifted development features and the 192 [paired development fixtures](../scope/data/pairs.jsonl). The original trials used one thread per numerical library.
2. Use [fourth trial synthesis](../scope/REPRODUCE.md#replay-the-fourth-trial-from-audio) to populate `T/wav` outside the repository. No test-time encoder states are needed. These clips become development examples only **after** that trial has closed.
3. Rebuild the fourth cache from its original PCM and compare all six development sets. The script verifies the held-out PCM digests against each prior run. The three historical sets each contain 120 supported and 60 unsupported utterances.

```sh
export OPENBLAS_NUM_THREADS=1 MKL_NUM_THREADS=1 OMP_NUM_THREADS=1
H=research/acoustic/incremental/crosscheck
python "$H/archive4.py" "$M" "$T/wav" "$R/fourth"
python "$H/assess_checks.py" "$M" "$W" "$R/second" "$R/third" "$R/fourth" > "$R/assessment.json"
cmp "$R/assessment.json" "$H/results/assessment.json"
```

The compact tail reads exactly the prefix used by the direct path. The two tests never supply target labels or full utterances to an online head. Only experiment B consumes local ASR results. It keeps a copy of the last two columns of the existing 21-column lexical checkpoint and compares against the full model at each utterance end. The other columns never select a field or a calculation. The full lexical file is read at startup. The small support matrix is the retained parameter count, not the download size.

`early40` reserves 40 ms per update as in previous development reports. These runs use cached encoder features. No CPU response-time claim follows from these counts.

## Regrade the archived timing run

From the repository root, with Node 22 or later, run the following in a clean checkout. This verifies the stored source hashes, order and PCM digests against the retired trial, checks the intermediate programs, then executes and scores the candidate's programs. This step does not load the model, access the network or measure your hardware.

```sh
H=research/acoustic/incremental/crosscheck
CHECK=$(mktemp -d)
node "$H/report.mjs" "$H/results" > "$CHECK/summary.json"
cmp "$CHECK/summary.json" "$H/results/summary.json"
```

## Time a separate local replay

Use the model directory and synthesized fourth-round speech from above, including `example.wav`. Start with the published source files and an unused output path. The program reads the published eligibility decision, warms the selected path once and processes 180 inputs one at a time. It writes a raw trace with no transcript. The reporter compresses it and prints the decision. Wall-clock timings depend on hardware and load. Keep new measurements separate from the saved result.

```sh
python "$H/measure.py" "$M" "$T/wav" "$R/perf"
node "$H/report.mjs" "$R/perf" > "$R/perf/summary.json"
```

B did not meet the cost ceiling in the original development run. No selection on repeated timings, new holdout, browser promotion or change to the shipping planner followed.
