# Five formats on the same local model

This is a follow-up to the original [four-format pilot](PROTOCOL.md). To keep the older results reproducible, the old input, raw generations and browser readings remain unchanged. This run compares a new representation with all four earlier ones on the same CPU at the same point in development. The compact language and the longer Daero program run in the **same** interpreter. The other three formats use OpenUI Lang, json-render and A2UI with the [locked dependencies](package-lock.json).

## Frozen before decoding

[pilot7.json](pilot7.json), SHA-256 `967ca11fa3996e6d90b5cbc220129e67536b1263aa8c6f9f8ddf9f860f63c24d`, extends [pilot.json](pilot.json) with one new goal and one new syntax description. The new question asks for the mean of two swim times. The other four questions, all their label patterns, input vectors, format instructions and examples are identical to the pilot. No measured question appears in the format prompts. These are developer-written and known questions. They are not independent test data.

Run the same five goals once in each of the five formats, rotating the first format one place per goal. This gives each position to each format once. Load one Qwen3-4B-Instruct-2507 Q4_K_M, llama-cpp-python 0.3.38, 2 CPU threads, seed 23, greedy sampling with repetition penalty 1.04, 320 tokens and a 240 s limit per response. Warm all five fixed instructions before timing. Restore each exact prefix, then measure from tokenization of the user request to the first nonempty chunk and end of generation. Include invalid completions and timeouts in the elapsed times. Count tokens by retokenizing each completed response. No retry, grammar, server-side templates, planner or local shortcut. All five receive the common system constraint of two numeric inputs initially 1, in user order, and one numeric output. The actual formula must be inferred. This tests model output for a narrow task.

Score each raw response with [the original browser driver](driver.js) and a [passive calculator gate](score.js). The new arm compiles the single returned line once before mounting. Require exactly two numeric inputs and one unconditional live result. No corrections. The other arms keep their original gates. Do not add the validation, compilation or rendering time to the generation clock. The same offline renderer for Daero handles both forms.

Primary success requires the requested label order, a semantically labeled result, four correct readings and retention. Report separately the label-aware order check and the stronger check of initial values plus two single-field edits. Independent edits move from (18, 8) to (12, 8), then (12, 5). For the new goal these results must be 10 and 8.5. Keep all failures and publish all answers. One drawing of five requests per arm cannot establish performance on other applications, latency of speech, a universal format ranking, or production defaults.

## Reproduce

Follow the [comparison setup](README.md#reproduce) in a checkout with a speech-independent, local GGUF. No API key is needed. From the project root choose a private scratch directory and set the model path.

```sh
node research/comparison/replay.js --examples --v7
python3 research/comparison/generate.py "$MODEL" --v7 > "$WORK/answers.jsonl"
node research/comparison/replay.js "$WORK/answers.jsonl" --v7 > "$WORK/browser.jsonl"
node research/comparison/five.js "$WORK/answers.jsonl" "$WORK/browser.jsonl"
```

The independent install under `research/comparison` is needed for the real renderers. The saved-report check needs only standard project dependencies.

## Measurements

| Format | Ordered | By label | Also initial + single edits | Median first chunk | Median completion | Median tokens |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| Daero outline | 3/5 | 4/5 | 4/5 | 3.32 s | 16.97 s | 25 |
| Daero program | 4/5 | 5/5 | 5/5 | 3.65 s | 21.75 s | 41 |
| OpenUI Lang | 4/5 | 5/5 | 5/5 | 3.35 s | 23.41 s | 48 |
| json-render | 2/5 | 3/5 | 3/5 | 3.04 s | 60.40 s | 124 |
| A2UI · Lit | 3/5 | 4/5 | 4/5 | 4.21 s | 92.31 s | 166 |

An Intel Xeon Platinum 8573C host ran the CPU decoder with two threads. The environment allowed four CPU equivalents. The host also performed development tasks, including some lower-priority tests during the run. Load was not held constant. We measured one pass per request and format, with identical limits. Prefix preparation ranged from 12.7 to 29.3 seconds and loading took 10.8 seconds, both excluded. The elapsed times have no correction for workload or for the extra requests a production application might need.

The outline and program share the interpreter. They differ in both output syntax and the associated prompt examples. Their medians were 25 vs. 41 tokens and 16.97 vs. 21.75 seconds. On the swim question the outline used spaces inside its two field identifiers. The grammar rejected the result. The model had the right formula, but a person never got working controls. We retained that failure. Every arm reversed the fields for room capacity. Initial and single-field checks are secondary, allowing label-based mapping. These are small developer-known tasks.

All 25 [generated answers](../results/comparison/pilot7.jsonl) and [browser observations](../results/comparison/replay7.jsonl) are included. The comparisons and raw browser driver were fixed in `d909826`. Development of the general-purpose runtime continued during model generation. We repeated the entire browser replay from the original commit. All 25 observation rows matched byte for byte. The archived file uses that frozen runtime, including its bundle hash. `node research/comparison/five.js --check` revalidates the receipts and tables offline. Add `--all` to inspect the outcome and duration of every attempt. The [original offline viewer](../../demo/Daero-compare.zip?raw=true) covers the earlier four-format study.
