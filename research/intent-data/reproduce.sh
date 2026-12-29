#!/usr/bin/env bash
# Deterministic offline build and replay. Never fetch models or start training.
set -euo pipefail
if [[ $# -ne 1 ]]; then
  echo "Usage: PYTHON=python3 bash research/intent-data/reproduce.sh NEW_DIRECTORY" >&2
  exit 2
fi
base="$(cd "$(dirname "$0")" && pwd)"
gold="$base/results"
export PYTHON="${PYTHON:-python3}"
export PYTHONDONTWRITEBYTECODE=1
export LC_ALL=C.UTF-8
mkdir -- "$1"
out="$(cd "$1" && pwd)"
dev="$out/dev"
stage() { printf '%s\n' "$*"; }
check_file() { cmp "$1" "$gold/$2"; }
check_stream() { gzip -dc "$gold/$2.jsonl.gz" | cmp - "$1/$3.jsonl"; }
restore_stream() { gzip -dc "$gold/$1.jsonl.gz" > "$dev/$1.jsonl"; }
stage '1/7   Build the corpus, independent Python references and counterexamples'
node "$base/train.mjs" "$out/train" > /dev/null
check_file "$dev/manifest.json" dev-manifest.json
check_file "$out/train/manifest.json" train-manifest.json
stage '2/7   Observe the frozen planners and score behavior'
node "$base/collect.mjs" "$dev/requests.jsonl" > "$dev/observations.jsonl"
check_stream "$dev" dev-observations observations
node "$base/grade.mjs" "$dev" > /dev/null
check_stream "$dev" dev-grading grading
check_file "$dev/report.json" dev-report.json
node "$base/fresh.mjs" "$out" > /dev/null
check_file "$out/fresh-report.json" fresh-report.json
stage '3/7   Export, check overlap, annotate and build a stricter training subset'
node "$base/export.mjs" "$out" > /dev/null
node "$base/audit.mjs" "$out" > /dev/null
node "$base/profiles.mjs" "$out" > /dev/null
node "$base/evidence.mjs" "$out" > /dev/null
node "$base/original/verify.mjs" "$out" > /dev/null
check_file "$out/original/report.json" original-report.json
node "$base/routing/audit.mjs" "$out" >/dev/null
check_file "$out/routing/report.json" routing-report.json
node "$base/routing/drafts.mjs" "$out" >/dev/null
check_file "$out/routing/draft-report.json" draft-report.json
"$PYTHON" "$base/routing/folds.py" "$out" > /dev/null
check_file "$out/conservative/manifest.json" conservative.json
"$PYTHON" "$base/routing/fold_coverage.py" "$out" >/dev/null
check_file "$out/routing/coverage-report.json" coverage-report.json
node "$base/routing/boundary.mjs" "$out" --initial >/dev/null
check_file "$out/routing/boundary-first.json" boundary-first.json
node "$base/routing/boundary.mjs" "$out" >/dev/null
check_file "$out/routing/boundary-report.json" boundary-report.json
cp "$base/viewer/review_summary.py" "$out/"
"$PYTHON" "$out/review_summary.py" --data "$out" "$out/review.json"
cp "$base/routing/load_data.py" "$out/conservative/"
for split in 0 1 2 3 4; do
  "$PYTHON" "$out/conservative/load_data.py" --holdout "$split" >/dev/null
done
for key in audit export-report profile-report evidence-report; do
  check_file "$out/$key.json" "$key.json"
done
if [[ -n "${DAERO_SCALE_DIR:-}" ]]; then
  "$PYTHON" "$base/prior.py" "$DAERO_SCALE_DIR" "$out" > "$out/prior.json"
  check_file "$out/prior.json" prior.json
else
  stage '      Optional full Flow overlap skipped. Set DAERO_SCALE_DIR to the existing corpus folder.'
fi
stage '4/7   Replay simulated corrections and measured ASR updates'
node "$base/speech/turns.mjs" "$dev"
node "$base/speech/observe-turns.mjs" "$dev/turns.jsonl" > "$dev/turn-offers.jsonl"
node "$base/speech/grade-turns.mjs" "$dev" > /dev/null
check_file "$dev/turn-report.json" turn-report.json
node "$base/speech/manifest.mjs" "$dev" > /dev/null
restore_stream streams
restore_stream speech-times
node "$base/speech/replay.mjs" "$dev/streams.jsonl" > "$dev/speech-offers.jsonl"
check_stream "$dev" speech-offers speech-offers
node "$base/speech/report.mjs" "$dev" > /dev/null
check_stream "$dev" speech-grades speech-grades
check_file "$dev/speech-report.json" speech-report.json
stage '5/7   Recompute packet queues from recorded measurements'
for key in limits energy timed plan-times; do restore_stream "$key"; done
cp "$gold/timed-env.json" "$dev/"
node "$base/speech/latency.mjs" "$dev" > /dev/null
check_file "$dev/latency-report.json" latency-report.json
restore_stream surface
cp "$gold/surface-env.json" "$dev/"
node "$base/speech/surface-report.mjs" "$dev" > /dev/null
check_file "$dev/surface-report.json" surface-report.json
stage '6/7   Run consistency tests'
DAERO_INTENT_DATA="$out" node --test --test-isolation=none "$base"/*.test.mjs
if [[ "${DAERO_NO_HTML:-0}" == 1 && "${DAERO_BROWSER_TEST:-0}" != 1 ]]; then
  stage '7/7   Skipped the browser copy (DAERO_NO_HTML=1)'
else
  stage '7/7   Build an offline review copy'
  node "$base/viewer/build.mjs" "$out" "$out/Daero-Intent-Lab.ko.html"
fi
if [[ "${DAERO_BROWSER_TEST:-0}" == 1 ]]; then
  node "$base/viewer/check.mjs" "$out" "$out/Daero-Intent-Lab.ko.html" "$out/screens"
fi
if [[ "${DAERO_SCREEN_REPLAY:-0}" == 1 ]]; then
  node "$base/speech/surface-capture.mjs" "$dev" "$out/surface-repeat"
  node "$base/speech/surface-report.mjs" "$dev" "$out/surface-repeat" > /dev/null
fi
stage "Verified · $out"
