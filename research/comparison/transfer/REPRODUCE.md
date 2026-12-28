# Reproduce the three-input experiment

[Report](README.md) · [Frozen protocol in Korean](PROTOCOL.ko.md) · [Prompts](formats.json) · [Answers](../../results/comparison/transfer) · [Separate main benchmark](../six/README.md#english)

Start from the repository root with Python 3.12, assertions enabled, and Node 24.22.3. The original generation used the same machine and model as the two-input study. All commands below use existing logs unless they explicitly request a new model run.

## Offline verification

No GGUF, trained Flow model or remote service is needed. The first commands use Python's standard library and Node built-ins. The source check also verifies the original two-input study and both package locks.

```bash
set -euo pipefail
t=research/comparison/transfer
r=research/results/comparison/transfer
main=research/results/comparison/six/qwen.jsonl
python3 "$t/protocol.py"
python3 "$t/test_analysis.py"
node --test "$t/compact.test.mjs" "$t/test_score.mjs"
python3 "$t/analyze.py" "$r/three.jsonl" --primary "$main" --replay "$r/three-replay.jsonl" | cmp - "$r/three.json"
python3 "$t/tables.py" --check
node research/comparison/six/labels.mjs three
```

The JSONL contains the original text and generation times. In the separate replay, each compact answer also has a `portable` field containing the browser observations for OpenUI, json-render and A2UI. Use the `compiled` and `passed` IDs in [three.json](../../results/comparison/transfer/three.json) to distinguish a compilable plan from one that solves the user's goal. The timed comparison always uses direct generations.

To rerun the overlap check, set `DATA` and `EXTRA` as in the [two-input study](../six/REPRODUCE.md#check-the-published-numbers-offline). Then run `python3 "$t/protocol.py" --overlap --data "$DATA" --extra "$EXTRA"`.

## Browser replay

Install the root and comparison dependencies as in the [main reproduction instructions](../six/REPRODUCE.md#replay-the-original-apps-and-build-the-viewer). Each launch runs offline. Use `CHROMIUM_PATH` to choose a local Chromium. Every new log must have a fresh name.

```bash
work=$(mktemp -d)
node "$t/check-ports.mjs"
node "$t/browser.mjs" --controls > "$work/controls.json"
python3 "$t/collect.py" --replay "$r/three.jsonl" --log "$work/replay.jsonl"
python3 "$t/analyze.py" "$r/three.jsonl" --primary "$main" --replay "$work/replay.jsonl" --other-host > "$work/check.json"
node research/comparison/six/labels.mjs three --browser | cmp - "$r/labels.json"
```

The [editor checks](check-ports.mjs) test handwritten calculations with one to six fields in all four integrations. These are independent of model accuracy. Inspect `changedEnvironmentKeys`, `observationDifferences` and `portable` in the check. A fresh replay records fresh timestamps. The analyzer checks program hashes, verdicts and readings against the originals. The last command independently replays wider OpenUI label characters and does not change scores. Omit `--other-host` to require the same Node and browser versions when replaying.

## Generate a separate replication

For the original collector use the [pinned local model and Python version](../six/REPRODUCE.md#collect-a-fresh-run). The runner requires the exact [control report](controls.json) and renderer versions. Use your own scratch path. Preserve both archived logs. The UTC cutoff must leave at least 75 minutes when starting. The collector reserves up to 59 minutes for setup and decoding, leaving a minute for final observation and shutdown. There is no retry.

```bash
cmp "$work/controls.json" "$t/controls.json"
export OPENBLAS_NUM_THREADS=1 OMP_NUM_THREADS=1 MKL_NUM_THREADS=1
python3 "$t/collect.py" --model "$MODEL" --primary "$main" --controls "$work/controls.json" \
  --until "$UNTIL" --log "$work/generated.jsonl"
python3 "$t/collect.py" --replay "$work/generated.jsonl" --log "$work/replayed.jsonl"
python3 "$t/analyze.py" "$work/generated.jsonl" --primary "$main" --replay "$work/replayed.jsonl"
```

The decision requires 24 complete groups. Using the existing questions again is a replication on public prompts. Use fresh prompts, controls and a distinct protocol for new generalization claims.
