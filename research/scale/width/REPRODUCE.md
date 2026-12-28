# Reproduce the Flow width study

[Results](README.md) · [Frozen design](PROTOCOL.ko.md) · [64 prompts and keys](goals.json) · [Case outcomes](CASES.md) · [CPU timing plan](FORWARD.ko.md) · [Earlier 228K study](../cpu/README.md)

Work at the repository root. Use Python 3.12 with assertions enabled and Node 24.22.3. The reference PyTorch build was 2.8.0+cpu. CPU only. The scoring path requires Node's synchronous module hooks. No model service or Kaggle account is involved.

## Replay without training or PyTorch

Run `python3 research/verify_benchmarks.py --only scale` to verify the published CPU and GPU reports and all new recording-task results. The steps below show how to inspect the width study by itself.

The archived predictions are gzip-compressed JSON. Each contains all 64 answers, including null predictions for declines. The JavaScript replay checks that the same graph compiles into the exact saved source and re-executes both checkpoints. Python checks the input and weight hashes, parameter counts, step history, paired results, numeric values and summaries. The structural validation and development summaries use the archived predictions and counts. To rerun structural validation, follow the full training path.

```bash
set -euo pipefail
d=research/scale
h="$d/width"
python3 "$h/study.py"
python3 "$h/test_study.py"
python3 "$h/test_cases.py"
python3 "$h/test_attempt.py"
python3 "$h/study.py" --oracle | node "$h/score.mjs" --oracle | cmp - "$h/controls.json"
node "$h/score.mjs" --replay "$h"/predictions/*.json.gz
python3 "$h/summarize.py" --check
python3 "$h/timing.py" --check
python3 "$h/tables.py" --check
python3 "$h/cases.py" --check
python3 "$h/cases.py" --case E31 --model 228k
```

The last command prints the exact saved app, expected values, actual readings and action score. Omit `--model` to see all available models. To inspect a decline, run `python3 "$h/cases.py" --case E01`.

The [case audit](CASES.md) is descriptive. It separates prechecks, the explicit reject action, the fixed 0.65 confidence threshold, and a failure to assemble or compile a graph. It observes a read of model scores and compares the same JavaScript selector's output with the complete archived prediction, including confidence and rank. A high terminal-action probability cannot establish the correctness of the rest of the app. Reasons for incorrect intent use the first mismatch in the listed order.

The [logit archives](logits) are the original JSON inputs to the JavaScript selector, compressed with gzip. We recovered them after scoring by running the same deterministic PyTorch forward pass and requiring an exact byte match to the SHA-256 stored with each first attempt before saving anything. The replay uses the original forward-pass hook, selection, validation and compilation. It never changes a threshold or an answer. To recover the scores again on the same CPU and PyTorch build, set the thread counts below and run the following in a fresh directory. The digest check deliberately fails if hardware or software changes a floating-point result.

```bash
scratch=$(mktemp -d)
for f in "$h"/predictions/*.json.gz; do
  model=$(basename "$f" .json.gz)
  OMP_NUM_THREADS=1 OPENBLAS_NUM_THREADS=1 MKL_NUM_THREADS=1 \
    python3 "$h/collect_logits.py" --output "$scratch" "$model"
done
```

## Use the trained predictors

Install a matching CPU build of [PyTorch](https://pytorch.org/get-started/previous-versions/) in an isolated Python environment. No third-party model package is necessary. A request must fit in 1–48 tokens using the original Flow tokenizer. The predictor can decline. Its raw program may be wrong. The JS selector and interpreter remain the same across model sizes. The larger weights are for this reference CPU implementation. The browser release has a fixed-width network.

```bash
export OPENBLAS_NUM_THREADS=1 OMP_NUM_THREADS=1 MKL_NUM_THREADS=1
python3 "$h/infer.py" --model 228k --ask '기록한 시간의 합계를 보고 싶어'
```

The request above illustrates the command syntax. A separate 2M development probe on the same text returned the minimum instead of the requested sum. It does not count toward the 64 test requests.

Use `published` for the original browser model or `natural403` for the Korean wording variant. The 228K reference models read the original browser files. Use `2m` for the [packed 2M model](weights/2m.json.gz). Inspect the [10M attempt](10m/attempt.json) before trying that size. A progress log alone cannot be loaded for inference. The int8 tensor payloads store shapes, per-tensor scales and Base64 bytes. Inference restores FP32 values from these tensors before running the network.

To regenerate saved predictions and compare them, use a fresh directory. Different PyTorch versions or CPUs can change the logits slightly. The replay comparison ignores the hash of the logits but checks the resulting program, the graph, the score and both readings for every request.

```bash
out=$(mktemp -d)
for archive in "$h"/predictions/*.json.gz; do
  model=$(basename "$archive" .json.gz)
  python3 "$h/infer.py" --model "$model" --output "$out/$model.json.gz"
  python3 - "$archive" "$out/$model.json.gz" <<'PY'
import gzip, json, sys
a, b = [json.loads(gzip.decompress(open(path, "rb").read())) for path in sys.argv[1:]]
for key in ("lock", "model", "weights", "parameters", "counts", "rows"):
    assert a[key] == b[key], key
print(a["model"], "same answers", "same logits digest", a["logits"] == b["logits"])
PY
done
```

The independent [forward-call timing](FORWARD.ko.md) uses synthetic tensors without decoding answers. Run on an idle CPU and keep all samples.

```bash
python3 "$h/timing.py" --measure > "$out/timing.json"
python3 "$h/timing.py" --check
```

The last command checks the published timing file. Compare your own file's `summary` separately. The same weights, batch size and tensor shapes do not guarantee identical wall-clock timings.

## Retrain the larger predictors

Generate the original [300,000 training rows and 4,096 validation rows](../README.md#재현) and set `DATA` to the directory of gzip files. The base seed-403 228K run has its own [reproduction steps](../cpu/README.md#재현). Extra text files are only for checking prompt overlap. The two larger models train from scratch on the original 300,000 rows.

The commands below describe a **new, unrestricted reproduction** on a machine with enough time. The archived experiment stopped new app generation at 23:12:35 UTC and limited training to 23:50 UTC on 2026-12-28. It has no 10M predictions. The example would generate them if training completes. For a future run with limited wall time, see the [separate CPU recovery path](../RESUME.ko.md#english). The two trainers write different logs.

```bash
export OPENBLAS_NUM_THREADS=1 OMP_NUM_THREADS=1 MKL_NUM_THREADS=1
base=$(mktemp -d)
for split in train valid; do
  gzip -dc "${DATA:?}/$split.jsonl.gz" > "$base/$split.jsonl"
done
inputs=(--train "$base/train.jsonl" --valid "$base/valid.jsonl")
python3 "$d/refresh.py" "$base/extra" "${inputs[@]}"
python3 "$h/study.py" --overlap --data "$base" --extra "$base/extra"
mkdir "$base/weights" "$base/predictions"
for size in 2m 10m; do
  folder="$base/$size"
  python3 "$d/train_scale.py" --device cpu --size "$size" --seed 403 --rows 300000 \
    --steps 4688 --batch-size 64 "${inputs[@]}" --out "$folder" > "$base/$size.jsonl"
  cp "$base/$size.jsonl" "$folder/training.jsonl"
  python3 "$h/infer.py" --model "$size" --pack "$folder" \
    --weights "$base/weights/$size.json.gz" > "$folder/packed.json"
  python3 "$h/infer.py" --model "$size" --weights "$base/weights/$size.json.gz" \
    --output "$base/predictions/$size.json.gz"
  python3 "$d/evaluate.py" --run "$folder" > "$folder/int8.json"
  python3 "$d/evaluate.py" --run "$folder" --fp32 > "$folder/float.json"
done
for name in 228k published natural403; do
  python3 "$h/infer.py" --model "$name" --output "$base/predictions/$name.json.gz"
done
node "$h/score.mjs" --replay "$base"/predictions/*.json.gz
python3 "$h/summarize.py" --folder "$base" > "$base/summary.json"
python3 "$h/tables.py" --folder "$base"
python3 "$h/collect_logits.py" --folder "$base" --output "$base/logits" \
  228k 2m 10m published natural403
python3 "$h/cases.py" --folder "$base"
```

The example runs jobs sequentially. The original study used two concurrent one-thread CPU jobs when time permitted. Training duration can change substantially with hardware and contention. Keep all new runs separate. The released prompts are public and cannot serve as a new first-exposure set.
