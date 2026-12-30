#!/usr/bin/env bash
# Local-only CPU audit. Saved first outputs and files are always read-only.
set -euo pipefail
d="$(cd "$(dirname "$0")" && pwd)"
r="$d/results"
py="${PYTHON:-python3}"
export DAERO_REFERENCE_DATE=2026-12-30 TOKENIZERS_PARALLELISM=false
export PYTHONDONTWRITEBYTECODE=1 OMP_NUM_THREADS=1 OPENBLAS_NUM_THREADS=1 MKL_NUM_THREADS=1
mkdir -- "${1:?Expected a new output folder, optionally followed by the prepared intent-data root}"
out="$(cd "$1" && pwd)"
if [[ $# -ge 2 ]]; then
  input="$(cd "$2" && pwd)"
else
  input="$out/intent"
  DAERO_NO_HTML=1 PYTHON="$py" bash "$d/../intent-data/reproduce.sh" "$input"
fi
dev="$input/dev"
node "$d/../parallel/export.mjs" "$input" > "$out/parallel.jsonl"
"$py" "$d/../execute/train_data.py" > "$out/training.jsonl"
export DAERO_INTENT_DEV="$dev" DAERO_PARALLEL_ROWS="$out/parallel.jsonl"
node --test --test-isolation=none "$d/../guard/guard.test.mjs" "$d/"*.test.mjs "$d/../compose/"*.test.mjs "$d/../execute/"*.test.mjs "$d/../parallel/network.test.mjs" "$d/../parallel/grammar/grammar.test.mjs" "$d/../parallel/speech/compare.test.mjs"
"$py" "$d/corpus.py" --stats > "$out/train.jsonl"
"$py" "$d/corpus.py" --dev --stats > "$out/dev.jsonl"
node "$d/parity.mjs"
node "$d/confirm.mjs" "$out/reviews.jsonl"
cmp "$r/free/reviews.jsonl" "$out/reviews.jsonl"
"$py" "$d/../compose/corpus.py" > "$out/compose-train.jsonl"
"$py" "$d/../compose/corpus.py" --dev > "$out/compose-dev.jsonl"
"$py" "$d/independence.py" "$dev" "$out/parallel.jsonl" "$out/training.jsonl" "$out/compose-train.jsonl" "$out/compose-dev.jsonl" "$out/train.jsonl" "$out/dev.jsonl" "$r/prompts/"*-requests.jsonl
"$py" - "$out" "$d" <<'PY_CHECK'
import sys,hashlib,json
from pathlib import Path
out,d=map(Path,sys.argv[1:])
t=json.loads((d/'results/training.json').read_text())
for key in ('train','dev'):
 assert hashlib.sha256((out/(key+'.jsonl')).read_bytes()).hexdigest()==t[key+'Hash']
for key in ('single','family'):
 assert hashlib.sha256((d/(key+'.json')).read_bytes()).hexdigest()==t[key]['sha256']
PY_CHECK
for kind in pairs records;do
  "$py" "$r/prompts/$kind.py" > "$out/$kind.jsonl"
  cmp "$r/prompts/$kind.jsonl" "$out/$kind.jsonl"
done
"$py" "$d/gold_check.py" "$out/records.jsonl" "$out/pairs.jsonl"
node "$d/order.mjs" "$out/order.json"
cmp "$r/order.json" "$out/order.json"
node "$d/capacity.mjs" "$out/capacity.json"
cmp "$r/capacity.json" "$out/capacity.json"
node "$d/regression.mjs" "$dev" "$out/regression" --regress
cmp "$out/regression.json" "$r/regression.json"
gzip -dc "$r/regression.jsonl.gz" | cmp - "$out/regression.jsonl"
node "$d/speech.mjs" "$dev" "$out/speech" --replay "$r/speech/timings.jsonl.gz" > "$out/replay.log"
cmp "$out/speech/report.json" "$r/speech/report.json"
gzip -dc "$r/speech/details.jsonl.gz" | cmp - "$out/speech/details.jsonl"
if [[ "${SPEECH:-0}" == 1 ]]; then
  node "$d/speech.mjs" "$dev" "$out/new-speech" > "$out/new-speech.log"
fi
for kind in free records pairs; do
  dst="$out/$kind"
  node "$d/blind/collect.mjs" "$r/prompts/$kind-requests.jsonl" "$dst"
  cmp "$dst/masked.jsonl" "$r/$kind/masked.jsonl"
  if [[ $kind == free ]]; then
    node "$d/blind/prepare.mjs" "$dst" "$r/prompts/free.jsonl"
    cmp "$dst/review.jsonl" "$r/free/review.jsonl"
    node "$d/blind/score.mjs" "$dst" "$r/free/reviews.jsonl"
  else
    node "$d/blind/records.mjs" "$dst" "$out/$kind.jsonl"
  fi
  node --input-type=module - "$r/$kind" "$dst" <<'JS'
import {readFileSync} from 'node:fs'
import assert from 'node:assert/strict'
const read=(folder,name)=>readFileSync(folder+'/'+name,'utf8')
const [ref,fresh]=process.argv.slice(2)
const captured=(p)=>JSON.parse(read(p,'capture.json')).answers
const grades=p=>read(p,'grades.jsonl').trim().split('\n').map(x=>JSON.parse(x,(k,v)=>k==='ms'?undefined:v))
assert.deepEqual(captured(fresh),captured(ref))
assert.deepEqual(grades(fresh),grades(ref))
JS
done
node "$d/audit.mjs" "$out/decisions.jsonl"
cmp "$out/decisions.jsonl" "$r/decisions.jsonl"
node "$d/static.mjs" "$out/static.json"
cmp "$out/static.json" "$r/static.json"
node "$d/report.mjs" "$out/report.html"
echo "Verified first outputs, labels, regression, decisions and streaming replay."
