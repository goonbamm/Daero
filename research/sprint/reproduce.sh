#!/usr/bin/env bash
# Git checkout required for the paired baseline. All outputs go to a new directory.
set -euo pipefail
cd "$(dirname "$0")/../.."
: "${MODELS:?set MODELS to the local directory containing the four speech models}"
models=$(realpath "$MODELS")
python=${PYTHON:-python3}
export PYTHON="$python" GENLET_PYTHON="$python" HF_HUB_OFFLINE=1
export OPENBLAS_NUM_THREADS=1 OMP_NUM_THREADS=3
out=$(mktemp -d "${TMPDIR:-/tmp}/daero-sprint.XXXXXXXX")
echo "Study directory $out"
reference=$out/reference
mkdir -p "$reference"
git archive 90e52e1 | tar -x -C "$reference"
ln -s "$PWD/node_modules" "$reference/node_modules"
mkdir -p "$reference/research/sprint"
cp research/goals/{browser,drive}.js "$reference/research/goals/"
cp research/sprint/judge.js "$reference/research/sprint/"

synthesize() {
  "${TTS_PYTHON:-$python}" research/generation/speech.py --models "$models" \
    --field --everyday --study "$1" --audio "$2" > "$2.log"
}

run() {
  local dir=$1 corpus=$2 audio=$3 file=$4
  (
    cd "$dir"
    node research/goals/browser.js ko "$models/zip-stream" "$audio" \
      "$models/faster-whisper-small" --zipformer --review="$models/zip-batch" \
      --field --early --tail --words --study="$corpus" --record="$out/$file.json"
  )
}

everyday=$PWD/research/goals/everyday.jsonl
blind=$PWD/research/sprint/holdout.jsonl
synthesize "$everyday" "$out/everyday"
synthesize "$blind" "$out/validation"
run "$reference" "$everyday" "$out/everyday" before
run "$reference" "$blind" "$out/validation" blind-before
run "$PWD" "$everyday" "$out/everyday" after
run "$PWD" "$blind" "$out/validation" blind-after
node research/sprint/report.js --directory="$out" | tee "$out/report.md"
