# Reproduce the two-input benchmark

[Study](README.md) · [Protocol in Korean](PROTOCOL.ko.md) · [Frozen source](https://github.com/goonbamm/Daero/tree/4e0ca04/research/comparison/six) · [Archived runs](../../results/comparison/six) · [Separate three-input experiment](../transfer/README.md)

Run from the root of the research checkout. The reference used Python 3.12 on Linux, Node 24.22.3, Chromium 156.0.8078.79 and two CPU threads for Qwen. Leave Python assertions enabled. The original `lock.json` covers the release JavaScript, model prompts, answer keys, measurement code and package locks. Check out the revision containing the results to run the later audits. A changed public runtime will fail the source check by design.

## Check the published numbers offline

To check both calculator studies, including the extra OpenUI observations, [equation identities](../equivalence/README.md#english) and the shipped viewer, run `python3 research/verify_benchmarks.py --only comparison` with Python 3.12 and Node 24. This reads the archived browser observations without running a browser.

The following two-input checks need only Python's standard library. They rebuild the tables from the original JSONL events, verify the sequence, hashes and timings, compare browser replays, independently test observed labels and numbers, and compare against both README tables.

```bash
set -euo pipefail
n=research/comparison/six
r=research/results/comparison/six
python3 "$n/suite.py" --verify
python3 "$n/test_suite.py"
python3 "$n/test_overlap.py"
python3 "$n/test_checks.py"
python3 "$n/report.py" --check
python3 "$n/stats.py" "$r/qwen.jsonl" | cmp - "$r/qwen.json"
python3 "$n/stats.py" "$r/small.jsonl" | cmp - "$r/small.json"
```

Each log starts with an environment header. A `begin` marks an attempt irrevocably started. A `trial` contains the exact answer, SHA-256, browser readings, timing and verdict. The final `end` closes the run. `genlet` is the historical key for Daero program. Times ending in `Ms` are milliseconds. `firstMs` is the first nonempty model output. `doneMs` marks generation completion. `actionMs` marks the browser acknowledgment after a stable edit. It counts toward the budget only if every check passed. `checkedMs` also includes later edits and validation. The two small predictors have no token stream.

To check overlap against training and prior evaluations, rebuild the uncompressed files using the [CPU instructions](../../scale/cpu/README.md#재현). Set `DATA` to the directory containing `train.jsonl` and `valid.jsonl`. Set `EXTRA` to the one containing `plain.jsonl`, `natural.jsonl` and `repeat.jsonl`. The scanned reference data and example files must match the historical versions. No Qwen weights are involved.

```bash
python3 "$n/overlap.py" --data "$DATA" --extra "$EXTRA" --goals "$n/goals.json" | cmp - "$n/overlap.json"
```

## Replay the original apps and build the viewer

Install both sets of dependencies. If a suitable Chromium is already installed, set `CHROMIUM_PATH` to its executable and skip the Playwright install. The apps run in an offline browser. This stage needs no network once dependencies are present. It does not generate any new Qwen answers.

```bash
npm ci
npm ci --prefix research/comparison
npx playwright install chromium
work=$(mktemp -d)
python3 -m zipfile -e research/scale/cpu/weights.zip "$work/models"
node "$n/test_judge.mjs"
python3 "$n/oracle.py" --all
for name in qwen small; do
  python3 "$n/run.py" replay --source "$r/$name.jsonl" --models "$work/models" --log "$work/$name.jsonl"
done
python3 "$n/view/build.py"
node "$n/view/test.mjs"
```

The small replay recomputes the original direct int8 predictions. Qwen replay supplies saved raw answers directly. Check the `sameRaw`, `sameScore` and `sameObservation` flags. The archived audit pins CPU model, OS and architecture, available parallelism and Node and Chromium versions. The fresh replay command below reports differences in these host fields. It still verifies the same source log, bundle, package lock, weights, per-case outputs, scores and observations. Omit `--other-host` to require identical host fields. The viewer build checks the original records independently of the local browser version. Open `dist/Daero-calculator-benchmark.html` locally. Its interactive previews reuse the local Daero interpreter. They do not contain a model or third-party renderers.

The viewer tests exercise both languages at four screen sizes, compare paired counts and filters with the raw trials, and open three exported calculators offline. Each export embeds the existing [Daero renderer and HTML exporter](../../../public/portable.js), the selected calculation and its initial state. It omits the trial logs and numbers typed during preview. The editor lets you change a formula yourself. A syntactically valid formula can still give the wrong result for a request.

```bash
for name in qwen small; do
  python3 "$n/audit.py" --other-host "$r/$name.jsonl" --summary "$r/$name.json" --replay "$work/$name.jsonl"
done
```

## Collect a fresh run

Use [the local llama.cpp setup](../../generation/README.md#collect-fresh-cpu-runs) and the [pinned Qwen3-4B-Instruct-2507 Q4_K_M](https://huggingface.co/unsloth/Qwen3-4B-Instruct-2507-GGUF/tree/a06e946bb6b655725eafa393f4a9745d460374c9). The script verifies the GGUF digest and llama-cpp-python 0.3.38 before decoding. Choose a new scratch directory. Set `MODEL` to the local GGUF file and `UNTIL` to your absolute UTC cutoff in ISO 8601. The archived study's deadline is historical. Do not use a new run to replace an unfavorable result.

```bash
export OMP_NUM_THREADS=1 OPENBLAS_NUM_THREADS=1 MKL_NUM_THREADS=1
python3 "$n/run.py" qwen --model "$MODEL" --until "$UNTIL" --log "$work/qwen-new.jsonl"
python3 "$n/run.py" small --models "$work/models" --log "$work/small-new.jsonl"
python3 "$n/stats.py" "$work/qwen-new.jsonl"
python3 "$n/stats.py" "$work/small-new.jsonl"
```

The original runner clears a batch timer when moving between formats. Its console can remain at `ready` and its admission check uses the conservative default of 250 seconds per new group. The per-attempt monotonic clock and the absolute deadline are separate. Run `python3 "$n/progress.py" "$work/qwen-new.jsonl"` from a second shell for a rolling estimate based on the last eight complete groups. The offline report checks both admission rules at every group start. The smallest surplus over either threshold was 8,590.9 seconds. A stopped process can be resumed with the same arguments and `--resume`. A started attempt without a receipt stays missing. A partial study cannot satisfy the primary criterion.

## Secondary analyses

[Masked review](REVIEW.ko.md) uses two shuffled label-only ballots. The saved votes let anyone recover the exact counts without using an evaluator model. The separate [diagnostics](diagnostics.py) include sensitivity to the deadline, whole-formula sign flips, the order of the two formats and prefix restoration.

```bash
python3 "$n/review.py" "$r/qwen.jsonl" --prepare "$work/masked"
python3 "$n/review.py" "$r/qwen.jsonl" --votes "$r/votes-1.json" "$r/votes-2.json" | cmp - "$r/review.json"
python3 "$n/diagnostics.py" "$r/qwen.jsonl" | cmp - "$r/diagnostics.json"
python3 "$n/signs.py" "$r/qwen.jsonl" --check "$r/signs.json"
```

The original ordered input pairs never put the second number above the first. As an additional check, [signs.py](signs.py) uses all five goals that explicitly mention negative output. It edits the second field first and checks (5,12), (7,7), (8,3) and (11,8), covering negative, zero and positive answers. It runs 25 known programs before replaying 25 saved model replies. It cannot alter the main decision. Omit the `--check` argument and its path to collect a new browser readback on stdout.

### Sensitivity to quoted labels

The original [admission rule](../score.js) treats quoted labels like syntax in OpenUI. [labels.mjs](labels.mjs) checks bounds for each format and reruns all completed OpenUI replies, including those that only required wider label characters. It masks only bounded string literals when checking syntax. The bytes sent to the original OpenUI renderer remain unchanged. Every previously admitted response serves as a control. Only new observations are saved. Timing a later replay cannot tell us when an initially rejected answer would have become interactive.

```bash
node --test "$n/test_labels.mjs"
node "$n/labels.mjs" two
node "$n/labels.mjs" two --browser | cmp - "$r/labels.json"
```

The [separate replay of the two JSON formats](../json-audit/README.md#english) also checks the originally admitted responses as controls. Its untimed observations are stored apart from the study logs.

For the OpenUI commands above, the second command needs only Node. The third requires Chromium and the original packages. It also checks the exact renderer bundle hash. Use `three` instead of `two` for the [three-field follow-up](../transfer/REPRODUCE.md).
