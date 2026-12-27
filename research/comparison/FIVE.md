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
