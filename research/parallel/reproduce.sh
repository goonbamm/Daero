#!/usr/bin/env bash
# Run from repo root. Read-only inputs, all new outputs in the specified directory.
set -euo pipefail
dir="$(cd "$(dirname "$0")" && pwd)"
gold="$dir/results"
py="${PYTHON:-python3}"
export PYTHONDONTWRITEBYTECODE=1 OPENBLAS_NUM_THREADS=1 OMP_NUM_THREADS=1 MKL_NUM_THREADS=1
mkdir -- "${1:?Expected a new output folder, optionally followed by a prepared intent-data folder}"
out="$(cd "$1" && pwd)"
if [[ $# -ge 2 ]]; then
  data="$(cd "$2" && pwd)"
else
  data="$out/intent"
  DAERO_NO_HTML=1 PYTHON="$py" bash "$dir/../intent-data/reproduce.sh" "$data"
fi

"$py" "$dir/short/validate.py" "$data/conservative"
node "$dir/export.mjs" "$data" > "$out/train.jsonl"
node "$dir/topology.mjs" "$out/train.jsonl" > "$out/layouts.json"
cmp "$out/layouts.json" "$dir/layouts.json"
if [[ "${TRAIN:-0}" == 1 ]]; then
  "$py" "$dir/train.py" "$out/train.jsonl" "$out/trained"
  cmp "$out/trained/model.json" "$dir/model.json"
fi
DAERO_INTENT_DEV="$data/dev" DAERO_PARALLEL_ROWS="$out/train.jsonl" node --test --test-isolation=none \
  "$dir/network.test.mjs" "$dir/grammar/grammar.test.mjs" "$dir/speech/compare.test.mjs"
node "$dir/dev.mjs" "$data/dev" "$out"
cmp "$gold/dev.json" "$out/dev.json"
gzip -dc "$gold/dev.jsonl.gz" | cmp - "$out/dev.jsonl"
gzip -dc "$gold/timings.jsonl.gz" > "$out/original.jsonl"
node "$dir/speech/compare.mjs" "$data/dev" "$out/replay" --replay "$out/original.jsonl" > /dev/null
cmp "$out/replay/report.json" "$gold/speech.json"
if [[ "${SPEECH:-0}" == 1 ]]; then
  node "$dir/speech/compare.mjs" "$data/dev" "$out/cpu" > /dev/null
fi

u="$out/blind"
mkdir "$u"
cp "$gold/blind/"{free.jsonl,reference.py,reviews.jsonl} "$u/"
"$py" "$u/reference.py"
cmp "$gold/blind/records.jsonl" "$u/records.jsonl"
node "$dir/blind/prepare.mjs" "$data" "$u"
cmp "$gold/blind/requests.jsonl" "$u/requests.jsonl"
node "$dir/blind/collect.mjs" "$u/requests.jsonl" "$u"
cmp "$gold/blind/masked.jsonl" "$u/masked.jsonl"
node "$dir/blind/score.mjs" "$u" > "$out/timings.log"
node "$dir/verify.mjs" "$out"
cmp "$gold/blind/grades.jsonl" "$u/grades.jsonl"
node "$dir/blind/functional.mjs" "$u"
node "$dir/coverage.mjs" "$data" "$out/train.jsonl" "$u"
cmp "$gold/blind/coverage.json" "$u/coverage.json"
printf 'Verified %s\n' "$out"

