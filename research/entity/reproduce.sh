#!/usr/bin/env bash
# Local-only CPU audit. Saved first outputs and files are always read-only.
set -euo pipefail
d="$(cd "$(dirname "$0")" && pwd)"
r="$d/results"
py="${PYTHON:-python3}"
export PYTHON="$py"
export DAERO_E5="${DAERO_E5:-$d/../semantic/e5}"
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
node --test --test-isolation=none "$d/../guard/guard.test.mjs" "$d/../nodes/nodes.test.mjs" "$d/"*.test.mjs "$d/../dynamics/dynamics.test.mjs" "$d/../edges/edges.test.mjs" "$d/../graph/graph.test.mjs" "$d/../probe/"*.test.mjs "$d/../compose/"*.test.mjs "$d/../execute/"*.test.mjs "$d/../parallel/network.test.mjs" "$d/../parallel/grammar/grammar.test.mjs" "$d/../parallel/speech/compare.test.mjs"
"$py" "$d/../probe/corpus.py" --stats > "$out/train.jsonl"
"$py" "$d/../probe/corpus.py" --dev --stats > "$out/dev.jsonl"

node "$d/confirm.mjs"

"$py" "$d/../compose/corpus.py" > "$out/compose-train.jsonl"
"$py" "$d/../compose/corpus.py" --dev > "$out/compose-dev.jsonl"
"$py" "$d/independence.py" "$dev" "$out/parallel.jsonl" "$out/training.jsonl" "$out/compose-train.jsonl" "$out/compose-dev.jsonl" "$out/train.jsonl" "$out/dev.jsonl" "$r/prompts/"*-requests.jsonl
node "$d/regression.mjs" "$dev" "$out/regression" --regress
cmp "$out/regression.json" "$r/regression.json"
for kind in free state; do
  dst="$out/$kind"
  node "$d/blind/collect.mjs" "$r/prompts/$kind-requests.jsonl" "$dst"
  cmp "$dst/masked.jsonl" "$r/$kind/masked.jsonl"
  node "$d/blind/prepare.mjs" "$dst" "$r/prompts/$kind.jsonl"
  cmp "$dst/review.jsonl" "$r/$kind/review.jsonl"
  node "$d/blind/score.mjs" "$dst" "$r/$kind/reviews.jsonl"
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
node "$d/../graph/examples.mjs"
echo "Verified first outputs, labels, regression, decisions."
