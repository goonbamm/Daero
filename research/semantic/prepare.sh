#!/usr/bin/env bash
# Optional for Git checkouts. The offline CPU bundle contains the selected assets.
set -euo pipefail
here="$(cd "$(dirname "$0")" && pwd)"
src="${1:?Expected an empty path for upstream assets}"
out="${2:?Expected a new folder for the E5 graphs}"
mkdir -- "$src"
mkdir -- "$out"
base=https://huggingface.co/Xenova/multilingual-e5-small/resolve/761b726dd34fb83930e26aab4e9ac3899aa1fa78
for file in tokenizer.json onnx/model_quantized.onnx; do
  curl --fail --location --proto '=https' --retry 2 -o "$src/${file##*/}" "$base/$file"
done
"${PYTHON:-python3}" "$here/extract.py" "$src" "$out" 3 6 12
