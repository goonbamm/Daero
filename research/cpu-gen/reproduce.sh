#!/bin/bash
set -euo pipefail
cd "$(dirname "$0")"
export CUDA_VISIBLE_DEVICES='' OPENBLAS_NUM_THREADS=1
weights=${1:?Pass directory containing the four GGUF files in models.json}
mkdir -p full short
python lengths.py "$weights"
for key in smol q25 q3 gemma; do
  case "$key" in
    smol) file=SmolLM2-135M-Instruct-Q4_K_M.gguf ;;
    q25) file=qwen2.5-0.5b-instruct-q4_k_m.gguf ;;
    q3) file=Qwen3-0.6B-Q4_K_M.gguf ;;
    gemma) file=gemma-3-1b-it-Q4_K_M.gguf ;;
  esac
  SHORT=0 ALLOW_BLANK='' python run.py "$weights/$file" > "$key.jsonl"
  SHORT=0 ALLOW_BLANK=1 python run.py "$weights/$file" > "full/$key.jsonl"
  SHORT=1 python run.py "$weights/$file" > "short/$key.jsonl"
done
node evaluate.mjs *.jsonl short/*.jsonl full/*.jsonl
python table.py
node viewer.mjs
