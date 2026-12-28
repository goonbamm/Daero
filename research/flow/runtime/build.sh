#!/usr/bin/env bash
# Build a separate candidate without touching any frozen source file.
set -euo pipefail
d=research/flow/runtime
root="$PWD"
mkdir -p dist
stage=$(mktemp -d "$PWD/dist/flow-build.XXXXXX")
cp -r public "$stage/"
mkdir "$stage/scripts"
cp scripts/build.js "$stage/scripts/"
cp LICENSE package.json "$stage/"
(
  cd "$stage"
  git apply --no-index --directory=. "$root/$d/start.patch"
  node scripts/build.js --flow
  cp dist/Daero-flow.html "$root/dist/Daero-start.html"
)
