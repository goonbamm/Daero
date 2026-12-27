#!/usr/bin/env bash
# Execute one study in a detached archive of a Git commit. Same grader for both
# releases, including the independent v0.6 test for the original regressions.
set -euo pipefail
cd "$(dirname "$0")/../.."
if [[ $# != 5 ]]; then
  echo 'usage: bash research/purpose/trial.sh REV CORPUS AUDIO_DIR OUTPUT-PREFIX voice|typed|everyday' >&2
  exit 2
fi
revision=$(git rev-parse --verify --end-of-options "$1^{commit}")
corpus=$(realpath "$2")
prefix=$(realpath -m "$4")
mode=$5
mkdir -p "$(dirname "$prefix")"
if [[ -e "$prefix.json" || -e "$prefix.rev" ]]; then
  echo "Refusing to overwrite a previous run in $prefix" >&2
  exit 2
fi
snapshot=$(mktemp -d "$(dirname "$prefix")/snapshot.XXXXXXXX")
git archive "$revision" | tar -xf - -C "$snapshot"
ln -s "$PWD/node_modules" "$snapshot/node_modules"
mkdir -p "$snapshot/research/"{purpose,sprint}
cp research/goals/{browser,drive}.js "$snapshot/research/goals/"
cp research/sprint/judge.js "$snapshot/research/sprint/"
cp research/purpose/{changes,dom,exercise,measures,unframed,ratio-check}.js "$snapshot/research/purpose/"
args=(--field --study="$corpus" --record="$prefix.json")
case "$mode" in
  everyday) ;;
  voice|typed) args+=(--purpose) ;;
  *) echo 'expected voice, typed, or everyday' >&2; exit 2 ;;
esac
if [[ "$mode" != typed ]]; then
  : "${MODELS:?Set MODELS to a directory with zip-stream, zip-batch and faster-whisper-small}"
  models=$(realpath "$MODELS")
  export PYTHON="${PYTHON:-python3}"
  export GENLET_PYTHON="$PYTHON" HF_HUB_OFFLINE=1 OPENBLAS_NUM_THREADS=1 OMP_NUM_THREADS=3
  args+=(ko "$models/zip-stream" "$(realpath "$3")" "$models/faster-whisper-small"
    --zipformer --review="$models/zip-batch" --early --tail --words)
fi
printf '%s\n' "$revision" > "$prefix.rev"
(
  cd "$snapshot"
  node research/goals/browser.js "${args[@]}"
)
