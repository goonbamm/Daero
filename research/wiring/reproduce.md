# Reproduce the wiring experiment

Run from a full checkout of the research branch with Git history. The frozen browser build used Node 24.22.3, the repository lockfile and Chromium 156.0.8078.79. Python 3.12.14 and PyTorch 2.8.0 CPU were used for training. Static inference uses JavaScript only.

## Build and verify archived results

```sh
npm ci
d=research/wiring
node scripts/build.js --wiring
sha256sum --check "$d/frozen.sha256"
python3 "$d/pack.py"
node --test --test-isolation=none "$d/"*.test.mjs
node "$d/verify.mjs"
PYTHON=python3 node "$d/verify.mjs" --full
```

Open `dist/Daero-wiring.html` or extract [Daero-wiring.zip](Daero-wiring.zip?raw=true). The default build omits this planner. Both verification commands check the deployed model and HTML hashes, measurements, observed proposal origins and recorded behavior. The full option regenerates all labels, verifies prompt overlap at the freeze commit, runs the operand control, recompiles the targets and reproduces the novelty analysis. It uses temporary disk space and needs the Git object for the freeze. A result of `advance: false` records the failed quality gate. These commands do not retrain the model or remeasure the browser.

[Open](open-actions.mjs) and [targeted](targeted-actions.mjs) judgments are a manual review of the sealed first outputs, bound to those exact records. Their assertions replay specific counterexamples and changed-input successes. They are unsuitable for scoring a different build without a fresh review. [Manual graphs](manual.mjs) are post-hoc diagnostics.

## Train from scratch

Use a Python environment with CPU PyTorch and NumPy. No GPU or API token is required. The random initialization and generator seeds are in [train.py](train.py), [corpus.py](corpus.py) and [augment.py](augment.py).

```sh
d=research/wiring
work=$(mktemp -d)
python3 "$d/train.py" "$work/initial.js"
python3 "$d/train.py" "$work/final.js" "$work/initial.js"
cmp "$work/final.js" public/wiring-weights.js
python3 "$d/parity.py" | node "$d/js-parity.mjs"
```

The second stage starts from the first stage's quantized weights and uses a fresh optimizer. Each stage logs loss, elapsed time and full supervised-slot matches on 384 development instances. Platform changes may change bytes. The last command compares the checked-in weights in Python and JavaScript. The extra parity cases check numeric positions and maximum token length. The remaining 94 cases come from a development seed.

```sh
python3 "$d/data.py" "$work"
node "$d/dev.mjs" "$work"
node "$d/collision.mjs" "$work/targets.jsonl"
```

The pointer control keeps the tokenized input and all other head logits unchanged. One alternative uses training counts conditioned on slot, operation and argument index. Another reverses positions within each score vector. These controls and the direct learned version use a single candidate. The four-candidate alternative reports the first valid program only. Exact-source match includes field names and defaults. It is a development diagnostic.

## Local browser replay

Use a system Chromium by setting `CHROMIUM_PATH` or install the Playwright browser. The harness uses a loopback server and blocks non-document requests. The UI check uses an offline in-memory document.

```sh
d=research/wiring
work=$(mktemp -d)
unzip -p demo/Daero.zip Daero.html > "$work/base.html"
unzip -p research/decomposition/Daero-graph.zip Daero-graph.html > "$work/graph.html"
for group in open targeted
do
  node "$d/browser.mjs" "$work/base.html" "$work/graph.html" dist/Daero-wiring.html "$d/$group.json" "$work/$group.jsonl"
  node "$d/summarize.mjs" "$work/$group.jsonl" "$d/$group.json" --first "$work/$group-first.json"
  node "$d/predict.mjs" "$d/$group.json" "$work/$group-first.json" > "$work/$group-predictions.json"
done
node "$d/ui.mjs" "$work/screens"
```

Both original baseline hashes are checked. The first responses determine behavior. Second visits contribute to latency and repeat consistency. A replay of these public goals is a regression test. A new first-exposure test requires freezing the candidate and criteria before obtaining new questions. See [PLAN.md](PLAN.md) and [FREEZE.md](FREEZE.md).
