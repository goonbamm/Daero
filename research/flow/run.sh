#!/usr/bin/env bash
set -euo pipefail
d=research/flow
work="${1:?pass a temporary directory}"
mkdir -p "$work"
py="${PYTHON:-python3}"
for mode in teacher rule common old; do
  n=20480
  out="$work/$mode.js"
  if [[ $mode = common || $mode = old ]]; then n=8192; fi
  if [[ $mode = teacher ]]; then out=public/flow-weights.js; fi
  "$py" "$d/checkdata.py" "$mode" "$n" > "$work/$mode.jsonl"
  "$py" "$d/fit.py" "$mode" "$out" | tee "$d/$mode-train.txt"
done
