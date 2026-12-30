#!/usr/bin/env bash
set -euo pipefail
src="$(cd "$(dirname "$0")" && pwd)"
ref="$src/results"
py="${PYTHON:-python3}"
export OMP_NUM_THREADS=1 OPENBLAS_NUM_THREADS=1 MKL_NUM_THREADS=1 PYTHONDONTWRITEBYTECODE=1
mkdir -- "${1:?Usage: bash reproduce.sh NEW_DIRECTORY PREPARED_SPEECH_DEV}"
out="$(cd "$1" && pwd)"
if [[ $# -ge 2 ]]; then
  dev="$(cd "$2" && pwd)"
else
  dev="$out/intent/dev"
  DAERO_NO_HTML=1 PYTHON="$py" bash "$src/../intent-data/reproduce.sh" "$out/intent"
fi
"$py" "$src/train_data.py" > "$out/train.jsonl"
"$py" "$src/dev_data.py" > "$out/dev.jsonl"
cmp "$src/dev.jsonl" "$out/dev.jsonl"
node "$src/prepare.mjs" "$out"
cmp "$ref/cores.json" "$out/cores.json"
cmp "$ref/split.json" "$out/split.json"
gzip -dc "$ref/counterfactual.jsonl.gz" | cmp - "$out/counterfactual.jsonl"
if [[ "${TRAIN:-0}" == 1 ]]; then
  "$py" "$src/fit.py" "$out"
else
  for k in A B C; do gzip -dc "$ref/$k.json.gz" > "$out/$k.json"; done
fi
node "$src/select.mjs" "$out"
cmp "$src/weights.json" "$out/weights.json"
cmp "$ref/selection.json" "$out/selection.json"
gzip -dc "$ref/development.jsonl.gz" | cmp - "$out/development.jsonl"
node --test --test-isolation=none "$src/"*.test.mjs
node "$src/regression.mjs" "$out/regression.jsonl"
gzip -dc "$ref/regression.jsonl.gz" | cmp - "$out/regression.jsonl"
u="$out/blind"
mkdir "$u"
cp "$ref/blind/"{free.jsonl,left.py,right.py,reviews.jsonl} "$u/"
for k in left right; do
  "$py" "$u/$k.py"
  cmp "$u/$k.jsonl" "$ref/blind/$k.jsonl"
done
node "$src/blind/prepare.mjs" "$u" "$out/train.jsonl"
cmp "$ref/blind/requests.jsonl" "$u/requests.jsonl"
node "$src/blind/collect.mjs" "$u/requests.jsonl" "$u"
cmp "$ref/blind/masked.jsonl" "$u/masked.jsonl"
node "$src/blind/check-free.mjs" "$u"
node "$src/blind/score.mjs" "$u"
cmp "$ref/blind/grades.jsonl" "$u/grades.jsonl"
node "$src/audit.mjs" "$out" "$dev"
if [[ "${SPEECH:-0}" == 1 ]]; then
  node "$src/speech.mjs" "$dev" "$out/speech" > "$out/speech.log"
fi
