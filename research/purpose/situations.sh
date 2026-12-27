#!/usr/bin/env bash
# Use the same locked product archives as the published measurements. The
# newer collection and interaction checks live only in the harness.
set -euo pipefail
cd "$(dirname "$0")/../.."
if [[ $# != 2 ]]; then
  echo 'usage: bash research/purpose/situations.sh RUN_DIRECTORY audio|before|after|before-typed|after-typed|model4|model08' >&2
  exit 2
fi
mkdir -p "$1"
dir=$(realpath "$1")
task=$2
before=ba6218395df146db8ab94174786c2035478080f0
after=149ebe6dc4c781cc0ab6a832e041d105b36dbf8a
corpus=research/purpose/corpus/situations.jsonl
audio="$dir/situations-audio"
prefix="$dir/situations-$task"
export HF_HUB_OFFLINE=1 OPENBLAS_NUM_THREADS=1 OMP_NUM_THREADS=3
case "$task" in
  audio)
    [[ ! -e "$audio" ]] || { echo 'Use a fresh directory for audio' >&2; exit 2; }
    PYTHONPATH="${TTS_PYTHONPATH-${PYTHONPATH-}}" "${TTS_PYTHON:-${PYTHON:-python3}}" \
      research/generation/speech.py --models "${MODELS:?Set MODELS}" \
      --field --everyday --study "$corpus" --audio "$audio"
    ;;
  before|after|before-typed|after-typed)
    code=$after
    mode=voice
    if [[ $task = before* ]]; then code=$before; fi
    if [[ $task = *-typed ]]; then mode=typed; fi
    bash research/purpose/trial.sh "$code" "$corpus" "$audio" "$prefix" "$mode"
    ;;
  model4|model08)
    model=$(realpath "${MODEL:?Set MODEL to the corresponding local GGUF file}")
    if [[ $task = model4 ]]; then
      [[ $(basename "$model") == Qwen3-4B-Instruct-2507-Q4_K_M.gguf ]]
    else
      [[ $(basename "$model") == Qwen3.5-0.8B-Q4_K_M.gguf ]]
      unset GENLET_PREFIX_CACHE
    fi
    export GENLET_THREADS=3 GENLET_GREEDY_CHECK=1 GENLET_OUTLINE=adaptive GENLET_GUIDED=1
    unset GENLET_GPU_LAYERS
    snapshot=$(mktemp -d "$dir/situations-model.XXXXXXXX")
    git archive "$after" | tar -xf - -C "$snapshot"
    ln -s "$PWD/node_modules" "$snapshot/node_modules"
    cp research/purpose/decoder.js "$snapshot/research/purpose/"
    cp "$corpus" "$snapshot/research/purpose/corpus/"
    cd "$snapshot"
    node research/purpose/decoder.js "$model" "$prefix.jsonl" situations
    ;;
  *) echo 'Unknown study condition' >&2; exit 2 ;;
esac
