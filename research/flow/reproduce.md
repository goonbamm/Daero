# Reproduce the Flow experiment

For the offline demo, extract [Daero-flow.zip](Daero-flow.zip?raw=true) and open `Daero-flow.html`. Inference uses JavaScript on the device. The default build omits Flow.

## Frozen builds

Start at the root of a clean research/flow checkout with full Git history. Run the blocks in one Bash session. The reference environment used Node 24.22.3, esbuild 0.25.12, Playwright 1.56.1, Chromium 156.0.8078.79 and Python 3.12.14 on Linux. Adjust `CHROMIUM_PATH` for your installation. Use fresh directories for each run. The harness records the exact input bytes and refuses to overwrite existing measurements.

```bash
set -euo pipefail
d=research/flow
results="$PWD"
work=$(mktemp -d)
git worktree add --detach "$work/frozen" 7ba9bef
cd "$work/frozen"
export CHROMIUM_PATH=/usr/bin/chromium
npm ci
node scripts/build.js --flow
unzip -p research/wiring/Daero-wiring.zip Daero-wiring.html > dist/Daero-wiring.html
sha256sum --check "$d/frozen.sha256"
python3 "$d/pack.py"
```

This pairs the original Wiring build from `8659de7` with Flow frozen before question authorship. To rebuild Wiring separately, run `node scripts/build.js --wiring` at `8659de7`. The manifest covers both HTML files, the model, runtime and assessment scripts. The packer checks it again before writing the standalone zip.

## Development checks and training data

Use the CPU build of PyTorch 2.8.0 and NumPy 2.5.5 for parity and training. Set `PYTHON` to the interpreter in that environment. No GPU, teacher model or API key is needed.

```bash
python3.12 -m venv "$work/venv"
export PYTHON="$work/venv/bin/python"
"$PYTHON" -m pip install numpy==2.5.5
"$PYTHON" -m pip install --index-url https://download.pytorch.org/whl/cpu torch==2.8.0+cpu
node --test "$d/constraints.test.mjs"
node "$d/phase1.mjs" > "$work/phase1.json"
node "$d/render.mjs" > "$work/render.json"
node "$d/pilot.mjs" > "$work/pilot.json"
"$PYTHON" "$d/checkdata.py" pilot | node "$d/checkdata.mjs" --pilot
"$PYTHON" "$d/review.py" score > "$work/review.json"
node "$d/contrast.mjs" > "$work/contrast.json"
"$PYTHON" "$d/parity.py" | node research/wiring/js-parity.mjs
"$PYTHON" "$d/checkdata.py" teacher 20480 > "$work/teacher.jsonl"
"$PYTHON" "$d/augment.py" > "$work/extra.jsonl"
cat "$work/teacher.jsonl" "$work/extra.jsonl" > "$work/all.jsonl"
node "$d/checkdata.mjs" < "$work/all.jsonl"
```

The 16 public Wiring tasks test manually authored programs and graphs. The older graphs are approximations. These fixtures measure what the compiler and renderer can express. The parity check compares Python and JavaScript logits for the quantized Flow weights on 384 development prompts and two boundary cases.

The pilot crosses eight quantities, four reductions and two grouping scopes. An independent author supplied two rewrites per graph in [teacher.jsonl](teacher.jsonl). The local GGUF samples measured throughput only. [review.py](review.py) shuffles with seed 507 and checks [blind.txt](blind.txt) against the quantity, reduction, grouping and both numeric results. The gate requires 103 of 128. Training reads the archived [review.json](review.json) and uses only accepted rewrites. The JSONL files emitted by the commands above contain graph targets.

## Optional CPU retraining

Run this separately from browser measurements. [run.sh](run.sh) replaces weights, reports and logs in its checkout. The second worktree keeps the frozen candidate and archived results intact.

```bash
git worktree add --detach "$work/train" 7ba9bef
(
  cd "$work/train"
  bash "$d/run.sh" "$work/fit"
)
cmp "$work/fit/all.jsonl" "$work/all.jsonl"
sha256sum "$work/fit/tuned.js" public/flow-weights.js
```

[fit.py](fit.py) reuses the [Wiring training loop](../wiring/train.py) with three CPU threads, batches of 64, seed 403 for initialization and shuffling, and seed 772 for each development set. [data.py](data.py) starts at seed 403 and draws legacy examples from [corpus.py](../wiring/corpus.py) at seed plus 11. All stages exclude the eight operation pairs in [PROTOCOL.md](PROTOCOL.md). Compare model hashes in `controls.json` and `tuned.json`. Platform differences can change the trained bytes.

| Comparison | Examples per arm | Epochs | Updates | Interpretation |
| --- | ---: | ---: | ---: | --- |
| `old` and `common` | 8,192 | 3 | 384 | Same requests and intended tasks, with legacy and expanded targets respectively. Both use Flow's decoder in [compare.mjs](compare.mjs). Group labels and action encodings differ. The retrained `old` arm is separate from the published Wiring baseline. |
| `teacher` and `rule` | 20,480 | 5 | 1,600 | Same graphs and training budget. Six copies of each accepted pilot row use the rewrite or the original rule sentence. Length sorting can change batch composition. |
| `tuned` | 12,288 extra | 3 | 576 extra | [augment.py](augment.py) resumes from the quantized teacher checkpoint with a fresh optimizer and seed 803 for data. It mixes 4,096 generated examples, 2,048 contrast examples and 6,144 variants from [colloquial.json](colloquial.json). |

Only the teacher arm received the extra stage. Use the initial matched arms to estimate the effect of rewriting. The reading and contrast probes are development diagnostics. The final training stage includes the same four contrast families.

## Paired browser replay

Use the frozen worktree after all training jobs stop. Copy the questions and their hashes from the separate seal commit. The harness sends only the request text to each app, serves fresh pages over loopback and blocks other requests.

```bash
cd "$work/frozen"
git restore --source=cdef9b6 --worktree -- "$d/open.json" "$d/targeted.json" "$d/sealed.sha256"
sha256sum --check "$d/frozen.sha256" "$d/sealed.sha256"
out=$(mktemp -d)
for group in open targeted
do
  node "$d/browser.mjs" dist/Daero-wiring.html dist/Daero-flow.html \
    "$d/$group.json" "$out/$group.jsonl" --group "$group"
  node "$d/summarize.mjs" "$out/$group.jsonl" "$d/$group.json" \
    --first "$d/$group-first.json" --blind "$out/$group-review.json" \
    > "$out/$group-summary.json"
done
node "$d/predict.mjs" > "$out/predictions.json"
node "$d/novelty.mjs" "$work/all.jsonl" "$out/predictions.json" > "$out/novelty.json"
```

Each arm gets four visits per open request (32 goals) and one per targeted request (16 goals). Order alternates. All attempts contribute to timing, measured from input dispatch through two animation frames. Load time is separate. Only the first visit per arm counts for behavior. The predictor reads the two first-response files beside the questions and checks source attribution.

Give independent graders the sealed criteria and randomized review files. Keep the `.key.json` files private until judgments are recorded. Follow [FREEZE.md](FREEZE.md) for changed-input checks, first actions, fallback attribution and required-edge tests. Novelty counts alone cannot establish success. For paired synthetic speech, follow [voice/README.md](voice/README.md) with `research/flow/open.json` as the goal file. These public questions now serve as regression tests.

## Check the archived evidence on the research branch

Return to the results checkout. The first verification reads the archived
files. The second also checks the deployed HTML bytes and recomputes
novelty from the training targets.

```bash
cd "$results"
npm ci
node research/flow/verify.mjs
mkdir -p dist
cp "$work/frozen/dist/Daero-flow.html" "$work/frozen/dist/Daero-wiring.html" dist/
bash research/flow/runtime/build.sh
bash research/flow/frame/build.sh
bash research/flow/frame/guarded.sh
node research/flow/verify.mjs --built --training "$work/all.jsonl"
node research/flow/frame/check.mjs
node research/flow/frame/guard.mjs
node research/flow/runtime/compare.mjs guarded
python3 research/flow/guarded/package.py
```

The last command verifies the corrected HTML hash, the recorded timing
and response checks, and the interaction reports before writing
[Daero-guarded.zip](guarded/Daero-guarded.zip?raw=true). Opening the rule
editor immediately after input exposed a lost edit in the earlier frame
build. The archive contains only the corrected HTML.

To repeat each timing test, substitute the corresponding candidate for the
second HTML argument to the paired harness and use fresh output paths.
Keep Wiring as the first argument. The [warm-up](runtime/start.patch)
experiment used `dist/Daero-start.html`, the [frame](frame/preview.patch)
experiment used `dist/Daero-frame.html` and the
[corrected preview](frame/guarded.patch) used `dist/Daero-guarded.html`.
All three leave the frozen pair intact. The [comparison script](runtime/compare.mjs)
takes `runtime`, `frame` or `guarded` and compares the corresponding
archived responses with the original observations. These public requests
can now test for regressions only.
