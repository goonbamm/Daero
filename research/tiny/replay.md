# Replay the first exposure

This evaluation used the committed model. Replay with the preserved requests. Once disclosed, they are regression data. Do not claim another first exposure after training on any of them.

```sh
npm ci
npx playwright install chromium
git show ef913a2:demo/Daero.zip > /tmp/daero-before.zip
unzip -p /tmp/daero-before.zip Daero.html > /tmp/daero-before.html
node scripts/build.js --tiny
d=research/tiny
node "$d/run.mjs" /tmp/daero-before.html dist/Daero-tiny.html "$d/goals.json" /tmp/new-daero-runs.jsonl
node "$d/report.mjs"
node "$d/inspect.mjs" /tmp/daero-before.html dist/Daero-tiny.html "$d/steps.json" /tmp/new-daero-actions.jsonl
```

The report reads the **archived** runs by default. Pass the new JSONL path as the first argument to report on a new run. Set `CHROMIUM_PATH` for a system Chromium. Navigation, OS load, cache, display cadence and browser versions can all affect frame results. Fresh pages start on the ordinary playground. Input is submitted immediately after a single full-text input event. Both measurements include preview and commit. A rejected request can leave the previous example on screen. Never count that example as a success.

The author used a separate local Qwen3-4B-Instruct-2507 Q4_K_M via llama-cpp-python 0.3.38. See [the fixed instruction and seeds](author.py), [raw output](author.jsonl), [extraction](prepare.py) and [questions](goals.json). No access to the candidate, training examples or benchmark scores. Generation is stochastic and may vary across software and hardware. The original responses are authoritative. The [overlap check](overlap.py) checks normalized strings, not semantic or pretraining overlap. The questions and acceptance criteria were committed before the comparison. The evaluator knew which build was which. The comparison is exploratory.

The [model-only diagnostic](alone.json) independently runs the same decoder without the older planner. It is not a third timed arm. A generated program that passes structural validation can still have the wrong behavior. The download is packaged by [pack.py](pack.py) with a frozen candidate hash.

After checking out the research branch with full history, run `node research/tiny/verify.mjs /tmp/daero-before.html dist/Daero-tiny.html` to verify the frozen revisions and archived measurements. Run `node research/tiny/diagnostic.mjs` to verify standalone predictions and list operations. Run `python research/tiny/overlap.py` to check the frozen tree and `python research/tiny/novelty.py` to compare accepted programs to training targets.
