# From a goal to a working app

This study describes the v0.4 goal planner and its 216 viewer trials. The [follow-up on comparison questions](../questions/README.md) adds a sequence model, 106 comparison trials and 60 speech runs measuring early entry and ranking. The browser tests cover all 382 entries. Historical measurements refer to the versions used when captured.

[한국어 요약](../../docs/goals.md) · [Offline reader](https://github.com/goonbamm/realtime-genapp/raw/refs/heads/main/demo/Genlet-goals.zip) · [Traces](../results/goals) · [Scoring code](report.js)

**Question.** If someone says “I want to finish a 360 page novel in 12 days”, can we infer what to record, the relevant state and the live outputs, and let them use the result before the recognizer declares the sentence final?

We separate recognition, design and execution. Test inputs are never sent to the production planner except as the current request or recognizer hypothesis. An app must respond correctly to changed values or button presses. Displaying an empty shell, finding a keyword or producing runnable source earns no credit by itself.

## Design

1. Keep an interpreter warm in the browser. Each recognition event replaces the previous hypothesis. A turn begins with the last committed surface. Explicit programs, examples and user recipes retain priority. A bare count or bill can be more specific when read as part of the whole request.
2. Infer many properties together, using overlapping spans of up to five words. For example, a limit, a history and grouping by category can all apply. Three sparse linear models score independent relations, masked numeric roles and measurements. A score is a ranking signal. It can exceed 1. Concepts come from [short authored phrases](concepts.txt), [context around numbers](effects.txt) and [quantities and dimensions](measures.txt). This is supervised learning over a bounded vocabulary of semantics. New phrases, quantities, relations and control flows can compose. Entirely new semantics may require another approach.
3. Copy quantities and units from the utterance. Build the dependency graph, infer unknowns as editable fields and generate live expressions, guarded transitions, lists and readouts. User-named resources can determine the number of inputs, debit operations and constraints. [Unit paths](../../public/units.js) can also learn unfamiliar unit names and traverse a chain of up to eight supplied rates in either direction. For example, a cylinder, density and sale by weight can produce a volume calculation followed by mass and price. Each relation can also be used independently. [Tests](../../tests/units.test.js) change the input values and generate paths of varying length and orientation.
4. Mark invented numeric defaults as samples. Validate source with the same bounded VM used for the hand-written language. Guard a provisional surface on partial evidence. Keep the machine and undo history on compatible retitles and new fields within one turn. Withdrawals and incompatible changes remain possible. Suppression of incomplete quantities helps avoid taking a partial number as a settled fact.
5. Optionally decode a broader request with a resident, grammar-constrained model. For likely calculations, ask first for **one expression**. Validate identifiers, functions and numeric evidence. Infer free variables and build the interface locally. Abstentions and malformed expressions fall back to full generation. Full mode streams only verified cumulative prefixes. Abort stale requests and drain old output before the next request. The browser can also ask for a full design explicitly. This remains an open inference path within the [VM language](../../docs/program.md).

### Training and distribution

`npm run train` fits the three models with Node and no network. `npm run check:data` regenerates them in memory and checks their exact bytes. [Dual ridge regression](../../scripts/ridge.js) solves `(XXᵀ + 0.12 I)A = Y` by Cholesky decomposition, then forms `W = XᵀA`. Sparse coefficients are rounded to 1/256 increments and values below 10/256 in magnitude are dropped. [Word features](../../public/terms.js) include English words, word pairs and character trigrams, plus Korean character n-grams across unstable space boundaries. The numeric [role model](../../public/role-terms.js) has its own feature extractor. See the code for normalization and feature weights.

| Model | Training rows including negatives | Outputs | Retained feature rows | JS bytes |
| --- | ---: | ---: | ---: | ---: |
| Goal | 2,770 | 64 | 6,775 | 295,408 |
| Numeric effects | 777 | 15 | 1,935 | 43,070 |
| Measurements | 845 | 37 | 2,176 | 57,698 |

The delivered code includes hand-written solvers and rules alongside these weights. The model inputs contain no full app definitions or target programs. People writing the phrases and rules saw development prompts and failures. This is a small research prototype. Scores on retests are regressions, with no statistical claim about real users.

## Experimental design

- **Historical reference.** [v0.3 records](../generation/README.md#free-form-program-synthesis) used twenty explicit free-form requests outside the grammar of that release. A resident 4B CPU model produced 16 runnable programs. Nine passed semantic checks. Median time to first control was 13.0 s among 19 streams with a control. Median completion was 41.34 s across all 20. This was a model timing run. These requests are visible to development and often specify behavior. They are useful for measuring regressions but are weak evidence for inferring goals.
- **Development.** [20 wishes](wishes.jsonl), comprising 12 Korean and 8 English goals, guided implementation. The compact 4B prompt returned `UNSUPPORTED` 14 times, produced five valid apps and passed zero of our strict interaction contracts. Our goal planner eventually passed 20/20 in a browser. Median through two animation frames and the functional check was 66.0 ms, p95 110.9 ms. The early compact baseline returned quickly in many cases because it declined.
- **First transfer.** [24 variations](transfer.jsonl) tested new subjects and combinations. The first frozen local design passed 9, returned no program for 9 and missed 6. A separate goal-oriented full model produced 19 valid programs but passed zero strict probes in this set. Several plausible single-use calculators failed because the probes required repeated entries or a particular interaction. After inspecting failures the planner passed 24/24. [Initial sources](../results/goals/transfer-first.jsonl) remain available.
- **Second transfer.** [24 more](open.jsonl) include 12 related requests and 12 new calculations. First trial with live fallback passed 18/24. We subsequently improved knowledge of dimensions and some modifiers, then ran the same set again.
- **Spoken transfer.** [16 new Korean goals](field.jsonl) were collected after the numeric effect model was fixed. The initial run preceded the new measurement model and speech corrections. The retest uses exactly the same audio.
- **Final challenge.** [20 more](fresh.jsonl) were written after freezing all three models. The first eight target familiar purposes, the next four combine relations and the final eight are harder problems. The author knew the system's capabilities. This is a small internal challenge with no independent author or blind human panel.

### Reading the clock

[Interactive tests](interactive.js) use a fresh document per request in warm Chromium on loopback. A neutral ledger replaces the startup app. There is no prior generated result in the tab. From input dispatch we time the first observed enabled control, generation stop, the second animation frame after stop and completion of the [DOM exercise](drive.js). A frame callback is a paint proxy. Failed generations are included in the stop distribution. Passing times are conditional on eventual success. Model first-token timestamps start at the server. They are a separate clock from the UI. We report medians and nearest-rank p95, one run per request per condition. Different code revisions, CPU load and test procedures preclude a controlled speedup ratio.

[Speech tests](browser.js) inject real-time synthesized audio as a `MediaStream`. The browser uses its regular AudioWorklet, 16 kHz PCM, WebSocket bridge, speech server, recognition events and renderer. The recognizer and planner never receive the reference transcript, end time or judge. `end = min(trimmed WAV duration, playback end callback)`. A negative time means a correct interaction finished before this conservative end. The final recognizer result may arrive much later.

An automated user probes each observable revision after two animation frames. It changes values, enters names or presses buttons. The first passing interaction counts only while the previously observed fields, values, buttons and list rows survive later revisions, including the final one. A lost witness restarts the clock. A page can briefly display a plausible but wrong app. A failed final result never counts as early. The harness can stop a still-active microphone 2.4 seconds after playback ends. Warm model setup and browser launch are excluded. Synthetic clean speech in two voices per set cannot predict performance for human speakers, accents, noise or network delays.

The [wish probes](probe.js) and [transfer probes](transfer.js) expect particular actions, labels in Korean or English and visible outputs. For calculations, [open](open.js) and [final](fresh.js) try input-role permutations. They require the same visible output to track four changed input vectors. This allows different field orders and some alternative units. It can reward nonsensical labels or miss equivalent approaches. The print-time probe, for example, expects count times duration per item. Count divided by hourly output is also reasonable and fails this test. We leave the recorded criterion intact.

## Why these choices?

- [Learning to Infer Program Sketches](https://arxiv.org/abs/1902.06349) separates predicting a partial program from filling its gaps. We use small classifiers or an expression for part of the solution and deterministic completion for input types, dependencies and display. We do not train their model.
- [Span Pointer Networks for Non-Autoregressive Task-Oriented Semantic Parsing](https://arxiv.org/abs/2104.07275) motivates copying facts out of the request and predicting several properties at once. Our grounding code copies literal spans, normalizes Korean units and leaves unknowns editable.
- [Bag of Tricks for Efficient Text Classification](https://arxiv.org/abs/1607.01759) motivates a cheap word and n-gram baseline. Our estimator uses sparse ridge regression. This makes retraining possible in plain Node.
- [PredGen](https://arxiv.org/abs/2506.15556) and [Hiding Tool Latency in On-Device Cascaded Voice Agent through Speculative Execution](https://arxiv.org/abs/2610.07641) motivate starting work on a revisable prefix. Our speculation is limited to reversible in-tab execution, speech recognition and optional prefill. An early hypothesis cannot perform an external action.
- [Asuka-Bench](https://arxiv.org/abs/2606.05920) studies underspecified requests. Here, a particular design can be wrong even if it parses. The judges inspect outcomes on changed inputs, including the persistence of work across speech revisions. Our authored tasks, procedure and metrics are separate.

## Findings

### Can a shorter prompt alone do it?

The output budget is a major cost on this CPU. The [short program ablation](ablate.py) still took a median **30.07 s** on the old twenty and **24.63 s** on the twenty wishes. One decode was interrupted. Abbreviating a program does little for a model that takes hundreds of milliseconds per output token. For mathematical tasks, asking the model for a single expression is cheaper. It also narrows what the model can express.

| Expression-only pilot, CPU | Median for 20 questions | p95 | Explicit refusals on 8 unsuitable requests |
| --- | ---: | ---: | ---: |
| Qwen3.5 0.8B | 2.48 s | 3.42 s | 2 |
| Qwen3.5 2B | 3.35 s | 4.30 s | 3 |
| Qwen3 4B Instruct | 6.15 s | 11.40 s | 8 |

These are **raw decode timings**. The middle two columns give no correctness guarantee. The 4B model can still omit density when asked for mass or forget to account for the size of a tile. The combined-instruction pilot shared CPU time with other work and should not be used as a speed comparison. The default keeps separate prefixes for formulas and programs on one 4B worker when a corresponding model is supplied. An invalid formula can cost both attempts.

In the [startup trial](../results/goals/startup.jsonl) the first load, including filling the optional cache, took 97.38 s. Two new processes with that cache took 19.48 and 21.67 s. The files totalled 103,377,084 bytes. Three interleaved questions yielded identical raw text and program hashes across processes. The [initial variant](../results/goals/startup-hash.jsonl) rehashed the entire model on every start. See [cache security](../../SECURITY.md). A [cancellation trial](../results/goals/cancel.json) kept one model instance. The subsequent generation still took 31.27 s. Neither startup nor cancellation is a substitute for measuring end-to-end time.

### Spoken input

All recordings were synthetic. The two development suites use F2 and M2 for every request. The field set alternates F1 and M1 across sixteen different requests. A separate run synthesizes the same text again with F4 and M4. Each row is a separate run. The two earliest runs on the 24 Korean clips preceded later planner revisions. Variance in recognition boundaries and processor scheduling affects the number that finish before speech ends.

| Audio and method | Passed | By speech end | Within 250 ms | Within 500 ms | Median passing offset | Lost work | Incorrect interim |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| KO development, streaming | 23/24 | 16 | 21 | 23 | −249 ms | 0 | 2 |
| KO development, plus review | 24/24 | 17 | 19 | 23 | −261 ms | 0 | 2 |
| KO development, plus early review | 24/24 | 19 | 22 | 23 | −312 ms | 0 | 2 |
| KO development, early review repeat | 24/24 | 18 | 22 | 23 | −294 ms | 0 | 4 |
| EN development, Vosk | 15/16 | 6 | 7 | 12 | +308 ms | 0 | 8 |
| KO field, first attempt | 8/16 | 5 | 6 | 6 | −232 ms | 2 | 9 |
| KO field, same clips after revisions | 15/16 | 12 | 15 | 15 | −564 ms | 1 | 1 |
| KO field, revised preview hold and conditional Whisper | 16/16 | 15 | 15 | 15 | −652 ms | 0 | 0 |
| KO field, same requests with F4/M4 | 15/16 | 14 | 14 | 14 | −796 ms | 0 | 1 |

“Lost work” counts trials where a previously passing witness did not survive. “Incorrect interim” counts trials with at least one observed incorrect interactive program. Both can be nonzero even when the final result passed. These probes do not check the accuracy of every word in a title, and they can miss a very short intermediate state.

On the F1/M1 conditional Whisper row the final transcript arrived a median **1.83 s after speech**. Only one clip needed Whisper. Two transducers heard 원기동 in place of 원기둥 (“cylinder”). The additional recognition pass corrected the word and the goal passed **8.51 s after speech**. At n=16 this is also the nearest-rank p95. None of these sixteen final attempts needed the language model. On the first run, some requests did need generation and the passing offset p95 was 28.78 s. The retest measures changes to inference, speech handling and timing together. It cannot isolate a causal gain from Whisper.

**Changed voices.** With the speech and design choices fixed, [two other synthetic voices](../results/goals/speakers-field-zipformer-ko-review-early-refine.json) read the same field prompts using the same seeds and speed. One failed. The recognizer omitted the sale in “빈 병을 모아 팔아서” and the interaction did not match. The cylinder trial used Whisper, passing 9.05 s after speech. No field request in this run used the generative server. These are familiar prompts with a change of acoustic input. This check isolates sensitivity to another pair of voices on known purposes.

**What the device shows.** In that run we also read the timing popover on passing cases. For those 15, the median [in-tab estimate](../../public/speech-clock.js) of the final interactive ruleset was 819 ms before the last detected sound. The median through the independent interaction was 796 ms before the trimmed clip end. The two measures use different endpoints and tests, which prevents interpreting this difference as a calibrated measurement error. The popover uses the latest sample with an absolute amplitude above 327 in 16-bit mono PCM. It discounts the remaining quiet part of the buffer and checks for enabled controls after two frame callbacks. A change of executable source excluding the title restarts the stable clock. It cannot judge correctness, and buffering, noise and speech pauses can bias the estimate. Only offsets stay in the tab. No microphone is needed for the offline reader.

### How often does it offer an app for unrelated requests?

[CLINC150](https://aclanthology.org/D19-1131/) is a separate English intent dataset. In a no-model-server run of `designGoal`, 99/3,000 validation, 5/100 out-of-scope validation, 139/4,500 test (3.09%) and 42/1,000 out-of-scope test (4.20%) requests received a proposal. These are **acceptance rates** for the initial challenge build. Some utterances overlap legitimate supported purposes. CLINC's labels do not say whether an app would be useful, so these counts cannot estimate error or precision. Only aggregate counts are included. The development split was used to inspect errors. There is no automatic web access, transaction or third-party submission from a generated app.

### Written requests in a browser

| Set and run | Passing | Passed in 100 ms | Passed in 250 ms | Stop p50, all | Stop p95, all | Verified p50, passing |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| Old twenty, early combined pilot | 15/20 | 14 | 14 | 42.2 ms | 51.59 s | 52.3 ms |
| Old twenty, mixed generation | 19/20 | 14 | 14 | 49.0 ms | 55.94 s | 66.9 ms |
| Old twenty, development | 20/20 | 20 | 20 | 36.5 ms | 50.0 ms | 52.6 ms |
| Old twenty, repeat | 20/20 | 17 | 20 | 46.3 ms | 72.5 ms | 61.4 ms |
| Old twenty, latest browser-only run | 20/20 | 20 | 20 | 32.8 ms | 61.6 ms | 46.3 ms |
| Second transfer, first | 18/24 | 10 | 10 | 8.45 s | 51.57 s | 73.3 ms |
| Second transfer, revised | 21/24 | 19 | 19 | 31.3 ms | 50.61 s | 42.7 ms |
| Final challenge, full 4B generation every time | 5/20 | 0 | 0 | 42.45 s | 65.50 s | 38.97 s |
| Final challenge, first | 9/20 | 7 | 8 | 8.32 s | 55.37 s | 78.7 ms |
| Final challenge, revised | 14/20 | 13 | 13 | 36.2 ms | 43.89 s | 54.0 ms |

In the latest browser-only run on the old twenty, p95 through behavioral verification was **82.7 ms**. The prior repeats show how much this moves. The [first challenge build](https://github.com/goonbamm/realtime-genapp/tree/1c158154a7880a51db8ba37b1e319340e395852d) contains the earlier measurements. All default runs start from a neutral ledger. The app also remembers a small set of exact successful server requests for the current tab. These tests do not reuse that cache.

The [second transfer](open.jsonl) initially passed 10/12 related and 8/12 calculation cases. Eleven requests stayed in the browser. The other 13 went to the server and eight passed. Among them six used just an expression, four attempted an expression and retried with the full language, three went straight to the full language. A fast failure and a quick working app both affect the stop median. This is why the fixed-time success counts are more informative.

On the [last twenty](fresh.jsonl) the initial levels were 5/8, 2/4 and 2/8. One of eleven server attempts passed. After the first attempt we changed Korean inflection handling, combined partial evidence about objects on loan, inferred a missing physical relationship, bound quantities to roles, added protection against missing amounts and prevented an unequal allocation from opening a generic equal split. The new levels were 8/8, 4/4 and 2/8. One of six server attempts passed. The first run estimates transfer to new wording better than the revised one.

For a more comparable control we ran the **same last 20 requests** through the current browser with [full generation forced](../results/goals/fresh-full.jsonl). This driver clicks the explicit AI button after the same input event. It verifies that every request reached the 4B worker, with the formula shortcut disabled for these calls. The transient local input preview is cleared before observing controls. Full mode uses the updated designer instructions, numeric normalization, grammar, validation and rendering. This control measures the current model path and differs from the historical v0.3 prompt. Across nineteen runs with a control, median first control was 13.80 s. The five passing tasks were the tank, patio, cone, production energy and semicircle. All five passed on the revised hybrid. Each condition ran once in the same order, with a separate warmed process, on shared cloud hardware. The runs were neither interleaved nor randomized. These results are descriptive.

**Failures worth inspecting**

- `deposit` shows the difference between detecting a number and detecting its role. In the original run the server used 690 in place of 6,900,000 won. The revised worker normalizes scaled won when all quantities survive reparsing. The browser can withhold a generated program whose numerical expressions lack a recognized monetary amount. A check for literal presence can reject useful unit conversions or miss a mix-up between a target and a monthly payment.
- `dose` asks for paving slabs. A model returned the area of the courtyard, missing the size of one slab. `rent` can take both decoding paths, then fail to calculate payback. `sandwich` requires subtracting a fixed fare once before division and rounding down. Model-generated arithmetic needs independent verification.
- `kayak` illustrates a false negative risk in the full-model comparison. The model compared two people and their luggage against a hard-coded limit and showed a binary message. The probe requires an editable limit and a numerical remaining margin. Never infer real-world safety from this generated example.
- `coffee` originally opened an equal bill splitter. Now the user can enter any roster of up to 64 names and positive weights. The app shows shares and allows deletions. The frozen probe expects a pool and **two fixed** numeric weights and readouts, so the revised version still fails this test. [Independent unit tests](../../tests/facts.test.js) check the roster behavior and the conservation of the rounded total.

## Reproduction

Run in a fresh checkout. Trials used Linux on a virtualized Intel Xeon Platinum 8573C CPU with four available logical processors, CPU-only inference with two model threads, Node 24, Chromium 156 and Python 3.12. Background activity and scheduling vary. No inference weights or private recordings are in the experiment files. The offline readers embed the measured traces and expected labels. The playground does not import the readers or test prompts.

### Verify the saved records

```sh
npm ci
npm run report:goals
npm run report:questions
npm run check:data
npm run study
npx playwright install chromium
node tests/goal-study.js
```

`report:goals` replays programs and verifies input order, selected source and prompt hashes, generated prefixes, machine outcomes and timing constraints. Browser interactions, server tokens and elapsed times were captured during the original run. The report does not claim to remeasure them or certify the provenance of the files. Some earlier captures predate the latest planner. For revision-sensitive experiments [freeze.js](freeze.js) saves normalized planner states indexed by replacement hypothesis. Static replay of server calls waits until their recorded end. It does not reproduce every streamed token.

### Measure live text requests

Follow the [GGUF setup, snapshots and hashes](../generation/README.md#collect-fresh-cpu-runs). Set `CHROMIUM_PATH` for a system binary if required. Use a POSIX environment for the optional fixed-prefix cache, with a new private folder inside a trusted directory. For an uncached run leave `GENLET_PREFIX_CACHE` unset.

```sh
export GENLET_PYTHON="$(command -v python)"
export GENLET_THREADS=2
export OPENBLAS_NUM_THREADS=1
model="../models/Qwen3-4B-Instruct-2507-Q4_K_M.gguf"
out="$(mktemp -d)"
node research/goals/interactive.js --offline > "$out/old-local.jsonl"
node research/goals/interactive.js "$model" --open > "$out/open.jsonl"
node research/goals/interactive.js "$model" --fresh > "$out/challenge.jsonl"
node research/goals/interactive.js "$model" --fresh --full > "$out/full.jsonl"
node research/goals/startup.js "$model" > "$out/startup.jsonl"
python research/generation/measure.py "$model" --threads 2 --guided --wishes > "$out/wishes.jsonl"
python research/generation/measure.py "$model" --threads 2 --designer --transfer > "$out/transfer.jsonl"
python research/goals/ablate.py "$model" short > "$out/short.jsonl"
python research/goals/ablate.py "$model" formula > "$out/formula.jsonl"
python research/goals/ablate.py "$model" combined > "$out/combined.jsonl"
```

For the other formula runs, change `model` to point to the 0.8B and 2B Qwen3.5 files from the same setup guide. [Raw runs](../results/goals) include interrupted and refused answers. The `--replay` option is solely a driver check. Its timing must be excluded from model statistics.

For the English acceptance check, use `data/data_full.json` from [CLINC](https://github.com/clinc/oos-eval) with Git blob `7a7b26c5f2dfbbf213f3e67d2dd0727e1af545aa`. Keep the file outside the checkout. The two commands print aggregates for the validation and test splits.

```sh
node research/goals/unrelated.js ../oos-eval/data/data_full.json
node research/goals/unrelated.js ../oos-eval/data/data_full.json --test
```

### Measure synthetic speech

See [synthesis and Vosk](../README.md#regenerate-the-synthetic-traces), [Zipformer downloads](../../examples/voice/README.md#한국어-저지연-실험) and [Whisper setup](../../examples/voice/README.md). The synthesis and inference steps may run in separate Python environments. Use the path to the interpreter with the optional recognition and model dependencies as `PYTHON` for the Node driver.

```sh
models=../models
out="$(mktemp -d)"
python research/generation/speech.py --models "$models" --wishes --audio "$out/audio" > "$out/wishes.log"
python research/generation/speech.py --models "$models" --field --audio "$out/field" > "$out/field.log"
python research/generation/speech.py --models "$models" --field --speakers --audio "$out/speakers" > "$out/speakers.log"
export PYTHON="$(command -v python)"
export GENLET_THREADS=2
model="$models/Qwen3-4B-Instruct-2507-Q4_K_M.gguf"
node research/goals/browser.js
node research/goals/browser.js en "$models/vosk-model-small-en-us-0.15" "$out/audio"
node research/goals/browser.js ko "$models/zip-stream" "$out/audio" --zipformer
node research/goals/browser.js ko "$models/zip-stream" "$out/audio" --zipformer \
  --review="$models/zip-batch" --early
node research/goals/browser.js ko "$models/zip-stream" "$out/field" \
  "$models/faster-whisper-small" --field --zipformer --review="$models/zip-batch" \
  --early --worker="$model" --retest
node research/goals/browser.js ko "$models/zip-stream" "$out/speakers" \
  "$models/faster-whisper-small" --field --speakers --zipformer --review="$models/zip-batch" \
  --early --worker="$model"
```

Without `--write` these runs only log to the terminal. To record a new trial, use a disposable checkout and add `--write`, which replaces the corresponding result in `research/results/goals`. Run `node research/goals/freeze.js speakers-field-zipformer-ko-review-early-refine` immediately after collecting the final example if you want that trial's offline frames. Do not overwrite first attempts in a contribution. Keep the previous evidence and assign a separate run name.
