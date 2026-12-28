# Replaying the recording projection experiment

Run from the repository root on the [research/scale branch](https://github.com/goonbamm/Daero/tree/research/scale). Use Python 3.12 with assertions enabled and Node 24. [Study design](PROTOCOL.ko.md) · [Study results](README.md) · [Raw output](results) · [Complete tables](TABLES.md).

## Verify archived programs

The following checks require neither dependencies nor model inference. The public model file is already in the repository. The two larger-data runs use the recorded score tensors before compilation and execution.

```bash
set -euo pipefail
p=research/scale/projection
python3 "$p/design.py"
python3 "$p/design.py" --oracle | node "$p/judge.mjs" --controls | cmp - "$p/controls.json"
node "$p/run.mjs" --check published "$p/results/published.jsonl"
for name in 228k 2m; do
  node --import ./research/scale/replay.mjs "$p/run.mjs" --check "$name" \
    "$p/results/$name.jsonl" "$p/results/$name.json.gz"
done
python3 "$p/results.py" --check
python3 "$p/tables.py" --check
python3 "$p/view/build.py" --check
```

The three JSONL files contain a header, two attempts per task and a closing count. Each attempt records the graph, exact source and observed results when available. The public predictor was called once per selector. The other models received the same per-task scores in both selectors. No secondary inference time is inferred from that shortcut.

The [lock](lock.json) covers code, prompts, answer keys, model digests, overlap evidence, controls and execution order. The SHA-256 digests check consistency with the repository. They cannot independently prove when a person first saw a prompt.

## Rebuild the lab and repeat the browser inspection

Install the repository's pinned npm dependencies with `npm ci`. Install Chromium with `npx playwright install chromium` or point `CHROMIUM_PATH` at a local executable. The interactive test uses an offline browser context.

```bash
p=research/scale/projection
out=$(mktemp -d)
python3 "$p/view/build.py" --output "$out"
ARCHIVE_ONLY=1 OBSERVED="$out/observed.json" node "$p/view/test.mjs" "$out/Daero-flow-lab.html"
python3 "$p/tables.py" --browser "$out/observed.json"
```

Omit `ARCHIVE_ONLY=1` to exercise the live model on the existing development examples. The archive test checks 384 stored statuses and source strings, sample insertion on each pass, manual interaction with different values, a standalone export, language switching, viewport overflow and unexpected network requests. The additional Python check compares those readings to the archived observations. The independent expected values are calculated in [tables.py](tables.py), without using the JS judge.

## Optional fresh replication

For a new run, keep outputs outside the locked directory. The public JS model needs only Node. For the CPU score tensors follow the Python environment instructions in the [width study](../width/REPRODUCE.md) and use the published weights.

```bash
p=research/scale/projection
out=$(mktemp -d)
node "$p/run.mjs" --collect published "$out/published.jsonl"
for name in 228k 2m; do
  python3 "$p/cpu.py" "$name" "$out/$name.json.gz"
  node --import ./research/scale/replay.mjs "$p/run.mjs" --collect "$name" \
    "$out/$name.jsonl" "$out/$name.json.gz"
done
python3 "$p/results.py" --folder "$out" > "$out/summary.json"
```

Recreating the [overlap audit](overlap.json) uses the uncompressed `train.jsonl`, `valid.jsonl` and the separate wording variants in the [CPU study](../cpu/README.md#재현). Run `python3 "$p/design.py" --overlap --data "$base" --extra "$base/extra"` from the same shell. The held-out pairs are checked against the actual operation labels in both training streams. Matching normalized text does not detect every paraphrase.
