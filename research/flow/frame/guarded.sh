#!/usr/bin/env bash
# Build only in a new disposable directory under dist.
set -euo pipefail
root="$PWD"
mkdir -p dist
stage=$(mktemp -d "$PWD/dist/flow-frame.XXXXXX")
cp -r public "$stage/"
mkdir "$stage/scripts"
cp scripts/build.js "$stage/scripts/"
cp LICENSE package.json "$stage/"
(
  cd "$stage"
  git apply --no-index --directory=. "$root/research/flow/runtime/start.patch" "$root/research/flow/frame/guarded.patch"
  node scripts/build.js --flow
  cp dist/Daero-flow.html "$root/dist/Daero-guarded.html"
)
