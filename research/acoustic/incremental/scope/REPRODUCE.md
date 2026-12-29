# Reproduce the scope checks on CPU

Use the repository root on `research/scale`. No remote job or GPU is involved. [Study design in Korean](DESIGN.ko.md) · [All development settings](results/GRID.ko.md).

## Verify the table offline

Python 3.12 is sufficient to reassemble the tables from the archived sweep files. This check verifies checkpoint IDs and duplicated controls. It does not retrain a detector.

```sh
A=research/acoustic
U="$A/incremental"
V="$U/context"
J="$U/agreement"
K="$U/scope"
R=$(mktemp -d)
python "$K/review.py" "$K/results" > "$R/GRID.ko.md"
cmp "$R/GRID.ko.md" "$K/results/GRID.ko.md"
```

## Build the additional clips

The [previous training recipe](../context/REPRODUCE.md#refit-the-heads) sets up PyTorch, NumPy, the frozen streaming Korean Zipformer, FFmpeg, Supertonic 2 and the two earlier speech feature directories. Use `M` for the pinned Zipformer directory, `TTS` for the pinned Supertonic 2 snapshot, `OLD` for the first training directory containing `wav` and `cache`, and `W` for the later directory containing `wav`, `cache` and `jitter`. Prepare those inputs outside the checkout. Use the full set of 4,976 fitting examples and the 144 original and shifted development examples. Do not add a previously released holdout to a fitting set.

```sh
export OMP_NUM_THREADS=1 OPENBLAS_NUM_THREADS=1 MKL_NUM_THREADS=1
python "$K/pairs.py" "$R/pairs.jsonl"
cmp "$R/pairs.jsonl" "$K/data/pairs.jsonl"
python "$U/prepare.py" "$M" "$TTS" "$W" "$K/data/pairs.jsonl" --jobs 2
python "$K/verify_data.py" "$W" > "$R/pair-audit.json"
cmp "$R/pair-audit.json" "$K/results/pair-audit.json"
```

This creates 960 deterministic synthetic fixtures, including 192 development clips. The two sides of each pair share a speaker. The six training voices are absent from the paired development set. The [PCM audit](results/pair-audit.json) checks all hashes, including byte equality between each new waveform and the corresponding feature cache signature. The manifests use seeds for synthesis. File digests can differ across software versions and CPU architectures. Only hashes, scores, scripts and synthetic text are stored here.

## Train the five controls

Use empty output paths. All paths below are private work folders. Checkpoints for unsuccessful configurations stay there. The old detector uses its original AUROC-based selection. The two triplet runs use the last epoch. The two temporal detectors select a checkpoint using the original and paired development sets. No retired test utterance participates in the loss or checkpoint selection.

```sh
python "$K/fit_guard.py" "$OLD" "$W" "$R/guard"
python "$K/fit_pairs.py" "$OLD" "$W" "$R/paired" --rank 0
python "$K/fit_pairs.py" "$OLD" "$W" "$R/ranking" --rank 0.5
python "$K/fit_local.py" "$OLD" "$W" "$R/pooled"
python "$K/fit_local.py" "$OLD" "$W" "$R/marked" --localize
for name in pooled marked
do
  python "$K/check_local.py" "$R/$name" "$W"
done
```

The first two paired runs have identical examples and parameter counts. Their relative loss differs. The local detector has six taps into 36-dimensional projected features. During training, only the marked setting restricts **where the main detector has to fire on a negative**. The training-time auxiliary classifiers are removed on export. During inference both local variants use every incoming frame. The equivalence check compares NumPy streaming updates and a PyTorch batch computation, including the final flush of every original and paired development item.

## Score all settings

Follow the [second](../context/REPRODUCE.md#replay-the-two-sealed-cohorts) and [third](../agreement/REPRODUCE.md) synthesis recipes. Point `SECOND_WAV` and `THIRD_WAV` at their respective WAV directories. Use the same [FLEURS archive](../REPRODUCE.md#natural-read-speech-control). Google's FLEURS, Conneau et al., is distributed under [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). No human recordings are redistributed. The hash checks reject a different recording, even if the filename matches.

```sh
python "$J/retired.py" "$M" "$SECOND_WAV" "$W/fleurs-ko-test.tar.gz" "$R/second"
python "$K/archive.py" "$M" "$THIRD_WAV" "$W/fleurs-ko-test.tar.gz" "$R/third"
for name in guard paired ranking pooled marked
do
  python "$K/assess.py" "$W" "$R/second" "$R/$name" --third "$R/third" > "$R/$name.json"
  cp "$R/$name/history.json" "$R/$name-history.json"
done
python "$K/review.py" "$R" > "$R/recomputed.md"
cmp "$K/results/GRID.ko.md" "$R/recomputed.md"
```

These sweeps reuse acoustic frames and assume 40 ms per intermediate computation. Development counts describe agreement of the five predicted values, with the same temporal decisions as the local runtime. None is a new VM, browser or latency measurement. A correction made using any of these counts requires a subsequent independent evaluation.
