# Does fewer output tokens mean a faster usable app?

[Run summary](../README.md) · [Scoring code](run.js) · [Per-request timing](../results/model.jsonl)

This is a small CPU feasibility test. Do not use it to rank model providers, languages or hardware. We used one quantization of one small model with a single prompt in each format. A short reference answer does not imply the model will follow it.

## Setup

The experiment uses the Apache-2.0 [Qwen3 0.6B GGUF checkpoint](https://huggingface.co/Qwen/Qwen3-0.6B-GGUF/tree/23749fefcc72300e3a2ad315e1317431b06b590a), file `Qwen3-0.6B-Q8_0.gguf`. Its SHA-256 is `9465e63a22add5354d9bb4b99e90117043c7124007664907259bd16d043bb031`. Keep weights outside the checkout. The repository contains no model or recorded completions.

The reference host used Linux x64, Python 3.12 and four CPU threads on a shared Intel Xeon Platinum 8573C VM. We built [llama-cpp-python](requirements.txt) locally with GCC, CMake and OpenMP. Other compilers, hardware and background jobs may affect latency and predictions. Browser tests and audio work ran during portions of the experiment. There is one trial per prompt and condition. The uncached pass ran first. The comparison is exploratory.

```sh
python3 -m venv .venv
. .venv/bin/activate
CMAKE_ARGS="-DGGML_NATIVE=OFF -DGGML_OPENMP=ON -DLLAMA_CURL=OFF -DGGML_CPU_ALL_VARIANTS=OFF" \
  CMAKE_BUILD_PARALLEL_LEVEL=3 python -m pip install -r research/model/requirements.txt
export PYTHON="$(command -v python)"
export OMP_NUM_THREADS=4 OPENBLAS_NUM_THREADS=1
MODEL=../models/Qwen3-0.6B-Q8_0.gguf
node research/model/run.js "$MODEL" > /tmp/genlet-model.jsonl
node research/model/run.js "$MODEL" --cache > /tmp/genlet-cached.jsonl
node research/model/report.js /tmp/genlet-model.jsonl /tmp/genlet-cached.jsonl
```

## Protocol

- Take the 26 app-building utterances in the [development set](../voice/prompts.jsonl), 13 per language. Give the model the original typed request and initial app. They are clean text, with no ASR. Negative prompts are outside this test. All requests are from the local grammar's supported domain.
- Use the same [system prompt builder and record decoder](../../model.js) as the playground. Only the examples, previous app encoding and object/array instruction differ. Alternate which format goes first on successive requests. Use newline-delimited JSON with either named fields or positional values. No grammar constraint, post-hoc repair or retry.
- Use the Qwen3 single-turn ChatML template with the empty thinking block, greedy decoding, 2,048-token context, at most 160 output tokens, seed 2026 and zero GPU layers. The [runner](infer.py) exchanges a local stream with the Node scorer. It bypasses HTTP and the playground's 30-second timeout to isolate inference.
- For uncached requests reset the model context before each prompt. The first JSON warm-up is discarded. For cached requests prepare one context for each fixed system instruction. Drop the user suffix before each reuse and verify the first computation starts at exactly the precomputed prefix length. Discard one warm-up per format. This measures a warm resident prefix. It excludes model loading and initial prefix preparation. It does not implement caching on any external API.
- Start the monotonic timer immediately before calling the streaming completion API. Measure first nonempty text, completion and arrival of the first nonempty complete record. A nonterminated line becomes available only after stream end. Timings omit rendering and browser/network overhead. Equal timestamps can reflect a single line with no trailing newline.
- Accept an output only if it ends normally and the entire nonempty app passes the schema. An exact match must have the expected fields, values, labels and control order. A valid translation or reordering can fail exact match. This deliberately strict metric does not judge open-ended usefulness.
- `firstCorrectMs` is reported only when the final output matches exactly. It refers to the first complete record, which may repeat an unchanged tool on edit requests. Compare latency on the intersection of correctly solved cases as well as reporting successes for each condition. There are few such cases here.

The first uncached measurements were taken with the reset-only runner. The subsequent instrumentation adds the prefix offset check and optional warm path. The reset-only clock boundaries, prompt, stopping rules and scoring stay the same.
