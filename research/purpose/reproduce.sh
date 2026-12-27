#!/usr/bin/env bash
# Full controlled comparison with one set of WAVs and preserved logs.
set -euo pipefail
cd "$(dirname "$0")/../.."
: "${MODELS:?Set MODELS to a directory containing all four models}"
export PYTHON="${PYTHON:-python3}"
export HF_HUB_OFFLINE=1 OPENBLAS_NUM_THREADS=1 OMP_NUM_THREADS=3
out=$(mktemp -d "${TMPDIR:-/tmp}/daero-purpose.XXXXXXXX")
echo "Study directory $out"
before=ba6218395df146db8ab94174786c2035478080f0
after=$(git rev-parse --verify "${CANDIDATE:-HEAD}^{commit}")
generate() {
  PYTHONPATH="${TTS_PYTHONPATH-${PYTHONPATH-}}" "${TTS_PYTHON:-$PYTHON}" research/generation/speech.py \
    --models "$MODELS" --field --everyday --study "$1" --audio "$out/$2" > "$out/$2.log"
}
run() {
  bash research/purpose/trial.sh "$1" "$2" "$out/$3" "$out/$3-$4" "$5"
}
legacy=research/goals/everyday.jsonl
generate "$legacy" everyday
run "$before" "$legacy" everyday before everyday
run "$after" "$legacy" everyday after everyday
for study in first second third validation; do
  corpus=research/purpose/corpus/$study.jsonl
  generate "$corpus" "$study"
  run "$before" "$corpus" "$study" before voice
  run "$after" "$corpus" "$study" after voice
  run "$before" "$corpus" "$study" before-typed typed
  run "$after" "$corpus" "$study" after-typed typed
done
node research/purpose/report.js --directory="$out"
