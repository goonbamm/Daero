# Measuring a generated behavior

[한국어 연구 노트](../../docs/generation.md) · [Language](../../docs/program.md) · [Raw runs](../results/generation) · [Original catalog study](../README.md)

The question is whether a user can start operating an app whose behavior was never registered with the host. We measure time to an enabled control, time to the **first prefix that already passes a behavioral check**, and whether the completed app still passes. A visible input can be useful before an app works. Counting it as a solved request would be misleading.

Run these commands from the repository root with Node.js 22 or newer. The report recomputes the scores using the interpreter. It needs no network, AI service, Python or microphone.

```sh
npm run report:program -- --detail
npm ci
npm run study
```

Open `dist/Genlet-study.html` for a standalone interactive reader in Korean. It shows 86 recorded attempts on 30 requests, including malformed output. Select a trial, move through its valid prefixes and actually use the controls. Times come from the CPU captures. Changing trials or restarting playback resets the machine. Stepping forward can preserve edits to matching fields. The reader is separate from the playground. Its recordings and probes are never compiled into the app or sent to the model.

## Browser comparison

Use a trusted clean checkout of [the v0.2 baseline](https://github.com/goonbamm/realtime-genapp/commit/4f2a38f1e3483be9cc97ab7d2780b6639ef711ef). The harness imports the baseline server as executable code. Set `CHROMIUM_PATH` for a local Chromium installation or use Playwright's browser.

```sh
npx playwright install chromium
git worktree add --detach ../genlet-v02 4f2a38f1e3483be9cc97ab7d2780b6639ef711ef
npm run bench:program -- --baseline ../genlet-v02
```

[The harness](browser.js) warms each tab with 14 requests, then alternates the order of 10 blocks of 14. One Chromium process runs the two catalog versions and the new compiler. The seven catalog requests repeat. The [new requests](tasks.js) vary identifiers, values, expressions and geometry within seven supported sentence families. Every one must display the expected fresh title and produce a specified change on click or edit. Failures stop the harness. Each sample has a truncated SHA-256 of the request to check for accidental reuse. The 140 distinct generated strings are synthetic variations, so they give no estimate of free-form intent coverage.

The clock starts just before dispatching a text input event. We first check for an enabled element with layout width, then wait for two animation frames. The latter approximates presentation. It does not measure display hardware. We also measure provisional fields on the subset of free-form requests for which the compiler identifies named inputs. The placeholder test checks for editable fields only.

| Run | v0.2 catalog p50 / p95 | Current catalog | Generated | Generated second frame p50 |
| --- | ---: | ---: | ---: | ---: |
| [First development capture](../results/program-browser-first.json) | 5.4 / 9.1 ms | 5.1 / 8.4 ms | 7.6 / 15.7 ms | 32.4 ms |
| [Second development capture](../results/program-browser-second.json) | 5.6 / 9.6 ms | 5.6 / 9.1 ms | 6.7 / 13.5 ms | 32.8 ms |
| [Release capture](../results/program-browser.json) | 5.4 / 8.8 ms | 5.3 / 9.4 ms | 7.0 / 14.6 ms | 32.5 ms |

The release capture had 135/140 generated controls within 16.7 ms. The first program in warm-up took 19.1 ms. Page load, speech and generation by a model are excluded. The recordings used headless Chromium 156.0.8078.79 at 1280 × 820 on Linux x64, Node 24, Xeon Platinum 8573C, four available logical CPUs. Timing varies with the host. Append `--write` only to deliberately replace the release recording.

## Example-based synthesis

[Induction](induction.js) supplies six numeric observations to [the search](../../public/induce.js), then tests five new inputs through the actual interpreter. The 300 functions come from ten families with 30 parameter sets each. The eight supported families passed all 240 held-out checks, counting one success per function. The alternating family produced 30 abstentions. Every one of the 30 hidden-break functions fit the observations but failed the held-out check. They change their rule only above the training range. This is a deliberate counterexample to inferring user intent from a perfect fit. See [counts](../results/generation/induction.json).

### Coupled updates

Can one short observation sequence teach several updates that read the same old values? The [generator](dynamics.js) samples 120 systems, half with two coordinates and half with three. Each new coordinate is a sum of the old coordinates with random integer weights from −2 to 2 and bias from −4 to 4. The browser gets five or six consecutive states in a Korean or English sentence. It receives neither the coefficients nor a reference program. We retain repeated states and rank-deficient cases. A separate integer determinant test on differences and a count of distinct inputs establish whether there is enough independent evidence under the solver's rule.

[Browser trials](../results/generation/dynamics.json) include the first request. The initial solve produced 107 buttons and 13 abstentions. Time from changing the request field to an enabled button of positive width had a median of 7.6 ms and p95 of 12.1 ms on the 107. The median to the second animation frame was 33.4 ms. For each generated button the harness typed two new starting states outside the sequence and clicked twice from each. All 107 matched the four expected vectors. These tests sample coefficients inside a known mathematical class. The grammar and linear algebra are implemented ahead of time. The individual update functions are unknown at compile time.

A separate **simulated follow-up** asks for an input that increases rank or contributes an extra independent check. The generator supplies its true next state only after the compiler has chosen a question. Replaying through the headless language and the same interventions resolved 11 cases in one answer and two in two answers. We exclude these simulated answers and the time to obtain them from first-turn metrics. Users may have no answer or may make mistakes.

```sh
npm run bench:dynamics
npm run bench:dynamics -- --seed 1901
```

The default seed is 1807455226. A [separate run with seed 3297026543](../results/generation/dynamics-3297026543.json) produced 112/120 working buttons and eight abstentions. Seven of those eight needed one correct additional answer in simulation. One needed two. In the recorded run median ready time was 7.6 ms and p95 was 13.2 ms. Run your own unsigned 32-bit seed to make different functions. Use `--write` only in a disposable checkout. A non-default seed uses a separate numbered file.

## Free-form program synthesis

The first [12 requests](prompts.jsonl) and [8 additional requests](holdout.jsonl) are project-authored regression fixtures outside the local sentence grammar at collection time. The extra set came after development of the first one. It has since been inspected. We send only the request and a common instruction with format examples to each model. [Probes](probe.js) run sequences of changes and check visible values using the same state machine as the browser. A stream must terminate cleanly and the final program must pass. The test suite includes reference solutions and negative controls. Probes do not exhaust all valid solutions. Some match label patterns or rely on the order of controls. We tightened them after seeing contradictory balances and full-seat indicators, a spurious upper bound and alternative Korean button labels.

| Method | Runnable | Pass | First control, median | First passing prefix on successes | End of stream, all |
| --- | ---: | ---: | ---: | ---: | ---: |
| Qwen3.5 0.8B | 0/12 | 0/12 | 6.1 s | — | 45.0 s |
| Qwen3.5 2B | 0/12 | 0/12 | 6.4 s | — | 44.1 s |
| Qwen3 4B | 7/12 | 5/12 | 26.9 s | 68.8 s | 80.4 s |
| Qwen3 4B with a grammar | 16/20 | 9/20 | 13.0 s | 37.3 s | 41.3 s |
| Qwen3 4B with short syntax | 12/20 | 6/20 | 7.8 s | 29.5 s | 39.3 s |

Both constrained runs had 19/20 responses with some control. The longer language passed 7/12 and 2/8, the shorter one 3/12 and 3/8. The first-control median excludes streams with no control. Prefix time uses complete lines whose execution can be validated, including the final unterminated line at stream end. [The scorer](score.js) can count a useful draft followed by a broken final program. Such a trial fails overall. Raw collection continues decoding after an invalid line. The playground can stop sooner and roll back. Times cover generation after loading the model and caching the instruction. They exclude browser rendering, the network and speech.

The initial format used four CPU threads and a 4,096-token context. Both constrained formats used two threads and 2,048 tokens. Instructions and load also changed. These are single runs per request under varying CPU contention. They cannot isolate the effect of a grammar or rank the models independently of the runtime.

### An external check

[Ten problems](stories.jsonl) take the first ten questions in file order from [OpenAI's GSM8K test file](https://github.com/openai/grade-school-math/blob/master/grade_school_math/data/test.jsonl), Git blob `e4c2ff4942b9a78bd74f04141224c11e28d12dc9`, under the [MIT license](GSM8K-LICENSE). Each has the same extra instruction to create an editable calculator. The original answers were excluded. We used the short language after the 20 prompts in the same process. [Each scenario](stories.js) requires one editable number with the initial value, the correct initial numeric result and two changes of that input that update **the same output** correctly. Other inputs may still be missing or wrong. A correct static answer cannot pass.

All ten programs ran. Seven passed all three values. The robe, alternating discount and overtime cases failed. The last one correctly computed $460 but hard-coded the 45 hours in a formula. Median first control was 13.0 s and median completion was 45.3 s. [Raw model output](../results/generation/stories.jsonl).

This probes source material outside our own sentence designs. The model may have seen GSM8K in training. The test covers calculators, and we do not pool its scores with the twenty interactive requests. There was no human study. No private prompts are included.

### Collect fresh CPU runs

The worker uses a single resident GGUF, llama-cpp-python 0.3.38, CPU inference, ChatML with thinking disabled when available, temperature 0, seed 23, repetition penalty 1.04 and at most 320 output tokens. Each iteration restores the fixed instruction prefix. See [worker.py](../../examples/model/worker.py), [measure.py](measure.py) and [the gateway](../../program-model.js). Generation is bounded. Truncation, a repeated fragment or invalid output can interrupt it.

Download the `Q4_K_M.gguf` file from each corresponding snapshot outside your checkout. Check the publishers' terms and SHA-256 digests before running. No weights are redistributed.

| File stem | Snapshot | SHA-256 |
| --- | --- | --- |
| Qwen3.5-0.8B | [Unsloth](https://huggingface.co/unsloth/Qwen3.5-0.8B-GGUF/tree/6ab461498e2023f6e3c1baea90a8f0fe38ab64d0) | `bd258782e35f7f458f8aced1adc053e6e92e89bc735ba3be89d38a06121dc517` |
| Qwen3.5-2B | [Unsloth](https://huggingface.co/unsloth/Qwen3.5-2B-GGUF/tree/f6d5376be1edb4d416d56da11e5397a961aca8ae) | `aaf42c8b7c3cab2bf3d69c355048d4a0ee9973d48f16c731c0520ee914699223` |
| Qwen3-4B-Instruct-2507 | [Unsloth](https://huggingface.co/unsloth/Qwen3-4B-Instruct-2507-GGUF/tree/a06e946bb6b655725eafa393f4a9745d460374c9) | `3605803b982cb64aead44f6c1b2ae36e3acdb41d8e46c8a94c6533bc4c67e597` |

```sh
python3 -m venv .venv
. .venv/bin/activate
CC=gcc CXX=g++ CMAKE_BUILD_PARALLEL_LEVEL=3 \
  CMAKE_ARGS="-DGGML_NATIVE=ON -DGGML_OPENMP=ON -DLLAMA_CURL=OFF -DGGML_CPU_ALL_VARIANTS=OFF" \
  python -m pip install -r examples/model/requirements.txt
export OPENBLAS_NUM_THREADS=1
models=../models
out=../genlet-trials
mkdir -p "$out"
for name in Qwen3.5-0.8B Qwen3.5-2B Qwen3-4B-Instruct-2507
do
  OMP_NUM_THREADS=4 python research/generation/measure.py \
    "$models/$name-Q4_K_M.gguf" --threads 4 > "$out/$name.jsonl"
done
model="$models/Qwen3-4B-Instruct-2507-Q4_K_M.gguf"
export OMP_NUM_THREADS=2
python research/generation/measure.py "$model" --threads 2 --guided --holdout > "$out/guided-$name.jsonl"
python research/generation/measure.py "$model" --threads 2 --brief --holdout --stories > "$out/all-short.jsonl"
head -21 "$out/all-short.jsonl" > "$out/brief-$name.jsonl"
sed -n '1p;22,31p' "$out/all-short.jsonl" > "$out/stories.jsonl"
python research/generation/prefix.py "$model" --threads 2 > "$out/prefix.jsonl"
```

To try one prompt first, use `--ids ko-temp` with `measure.py`. For a complete rerun, compare your records with [the archived files](../results/generation), then copy just the corresponding replacement files into `research/results/generation/` in a disposable checkout. Run `npm run report:program -- --detail` again. Each first row identifies the model and hashes its instructions and, where applicable, the grammar. The next rows store the raw model text, time of first nonempty text, line completion times and time to termination in milliseconds. The same header is preserved in both parts of the short run.

[The prefix experiment](prefix.py) alternates the order of two methods for the same 20 prompts. One starts at the end of the request. The other separately evaluates the first two thirds of its words, then measures remaining time to the first text. All 20 token prefixes matched and all first fragments were identical. Median wait fell from 4.45 to 2.20 s **if the prefix was already fully processed**. That work took 3.38 s at the median. For each pair, subtract `max(0, work − headStart) + remaining` from the normal wait. A hypothetical 2 s head start saves a median 0.99 s and helps 19 pairs. Starting at the same time instead costs 1.01 s at the median. This estimates overlap on text. Live speech can change the prefix, and the first emitted text does not imply a usable app.

After starting [the optional GGUF server](../../docs/model.md) on port 3000, run `node research/generation/resident.js` for a separate real-browser check using a Korean concentration prompt. It expects two editable inputs, three correct outputs and a repeat request with no second generation. Model output may fail. This smoke test is outside the benchmark.

## Speech in a browser

The [eight scripts](speech.jsonl) use two synthetic voices each. All eight clean texts work. The first endpoint from Vosk matched 7/16, full-file Whisper base 6/16 and small 11/16. Retrying with small only after a rejected Vosk result matched 13/16 in replay. This comparison can give the second recognizer more of the utterance. Spacing rules were adjusted after inspecting errors.

[Browser trials](trial.js) play a synthetic WAV in real time through a MediaStream. Only microphone acquisition is replaced. The AudioWorklet, 16 kHz mono PCM chunks, WebSocket, transcript revisions, recognizers and application are real. Continuous mode waits for a stop signal 320 ms after playback ends. We check the initial values, press the named button and inspect the new values. We require the track to stop.

- [Idle run](../results/generation/live.json) had 13/16 correct (6 Korean, 7 English), one wrong variable name and two declines. Time from end of playback to final transcript was a median 468 ms on eight first-pass trials and 6,621 ms on eight retries. The two groups differ in difficulty.
- [Concurrent CPU inference](../results/generation/live-loaded.json) had 11/16 correct and 23.57 s overall median time from speech end to final transcript. This was an opportunistic run under contention, with no attempt to hold load constant.
- [Replaying recorded interim texts](voice.js) with the current compiler found a sustained correct initial field before speech end in 10/16 idle trials. Complete correct behavior before speech end occurred in **0/16**. Two trials offered an incorrect or incomplete action during speech. These intermediate times are estimates derived from transcripts. The actual final actions were tested in the browser.

Follow [the TTS and Vosk setup](../README.md#regenerate-the-synthetic-traces) including FFmpeg. Place CTranslate2 snapshots for [base](https://huggingface.co/Systran/faster-whisper-base/tree/ebe41f70d5b6dfa9166e2c581c45c9c0cfc57b66) and [small](https://huggingface.co/Systran/faster-whisper-small/tree/536b0662742c02347bc0e980a01041f333bce120) under `../models/faster-whisper-base` and `../models/faster-whisper-small`. The reference used Python 3.12, faster-whisper 1.2.1, CTranslate2 4.9.5, CPU int8, a known language, no transcript hints and beam size one.

```sh
. .venv/bin/activate
python -m pip install -r research/voice/requirements.txt -r examples/voice/requirements-refine.txt ctranslate2==4.9.5
models=../models
audio=../genlet-audio
out=../genlet-trials
mkdir -p "$out"
python research/generation/speech.py --models "$models" --audio "$audio" > "$out/vosk.jsonl"
python research/generation/listen.py --models "$models" --audio "$audio" --threads 1 > "$out/whisper.jsonl"
export PYTHON="$(command -v python)"
node research/generation/live.js "$models" "$audio" "$models/faster-whisper-small"
node research/generation/bridge.js "$models" "$audio" "$models/faster-whisper-small"
```

The live harness uses the Python adapter and writes individual trials to stdout. Append `--write` to replace the idle capture intentionally. The bridge check runs two Korean cases through the Node server and its private speech child. It can also test an already running combined server by passing `http://127.0.0.1:3000` last. These are local synthetic tests. They establish neither recognition accuracy with human speakers nor timing over a remote connection. Never contribute personal recordings, private transcripts, model weights or credentials.

### Extra speech check for coupled values

Using the same virtual environment, models and audio folder, run these commands.

```sh
python research/generation/coupled.py --models "$models" --refine "$models/faster-whisper-small" --audio "$audio" > "$out/coupled.jsonl"
node research/generation/bridge.js "$models" "$audio" "$models/faster-whisper-small" --coupled
```

These are small development checks. [Eight offline transcriptions](../results/generation/coupled.jsonl) cover four different utterances in two voices. For the ambiguous full instruction (`demo0`), neither voice gave the right names and evidence. After inspecting commas around step separators in `demo3`, we made those commas optional. Both full-file small-model transcripts then compiled. The two short answers exercise the follow-up parser.

For the [six real-time browser trials](../results/generation/coupled-live.json), we typed the exact ambiguous request and then played only the reply (`demo1` or `demo2`). The two recordings of “이와 일” produced the correct behavior at a new starting point. Both “일과 이” replies were rejected. We also played the whole unambiguous `demo3` instruction. Both voices led to the expected transition from (7, 19) to (19, 26). End to final transcription took 7.94 and 6.38 s. The bridge harness accepts `--coupled --write` to replace this separate recording. We do not pool it with the 16 earlier trials.
