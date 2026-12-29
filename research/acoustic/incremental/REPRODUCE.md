# Reproduce the staged CPU comparison

Use a fresh directory outside the checkout. Run commands from the repository root with Node ≥22 and Python 3.12. The published test run used single-thread CPU inference on a Xeon Platinum 8573C, Linux x86-64, Python 3.12.14, Node 24.22.3 and FFmpeg 7.1.5. Paths below are relative to the repository root.

## Regrade without models or audio

Only Node is needed to check the traces. Replaying the saved decisions is deterministic. Repeating the CPU measurements will give different times.

```sh
A=research/acoustic
U="$A/incremental"
R="$(mktemp -d)"
cp "$U/results/runs.jsonl.gz" "$U/results/environment.json" "$R/"
node "$A/grade.test.mjs"
node "$U/judge.test.mjs"
node "$U/report.mjs" "$U/data/holdout.jsonl" "$R"
node "$U/inspect/make.mjs" "$U/data/holdout.jsonl" "$R" "$R/replay.html"
diff "$U/results/replay.html" "$R/replay.html"
diff "$U/results/summary.json" "$R/summary.json"
diff "$U/results/cases.jsonl" "$R/cases.jsonl"
python3 "$U/audit.py" --test "$U/data/holdout.jsonl" --results "$R"
python3 "$U/details.py" "$U/data/holdout.jsonl" "$R"
diff "$U/results/details.json" "$R/details.json"
diff "$U/results/CASES.ko.md" "$R/CASES.ko.md"
```

The [audit](audit.py) uses the Python standard library. It verifies assigned meanings, voices, unique normalized texts, seeds, available combinations and artifact hashes. The saved PCM hashes are computed on mono PCM16 bytes before packet padding. They do not establish that two different paraphrases are semantically independent. [The second check](details.py) recomputes stable timing and prediction matches for all paths with a structured prediction, paired sign tests, RTF and tail latencies. Its extra group breakdowns are exploratory.

## Microphone

Follow the [microphone setup](../REPRODUCE.md#microphone) including `A`, `M` and `D` and keep the environment activated. Keep one math thread for each process. The model in this directory runs without PyTorch or the speech synthesizer. It expects the Korean 2024-06-16 streaming Zipformer graphs specified in that setup.

```sh
export OPENBLAS_NUM_THREADS=1 OMP_NUM_THREADS=1 MKL_NUM_THREADS=1
U="$A/incremental"
W="$D/staged"
mkdir -p "$W"
python "$A/serve.py" "$M"
```

Visit `http://127.0.0.1:8787/?mode=staged` on that machine. **마이크 시작** starts transmission. **입력 종료** signals the end and **취소** cancels. The first form is provisional. Only a validated app can add rows. The ordinary `/` route keeps the original direct mode. No changes to the public Pages application are required.

The comparison server can switch to an ASR path. For a Python consumer that must not load the predictor, joiner or token table, see [the direct-only check](check_incremental.py). Use `Engine(model_dir, direct_only=True)` and `Staged().start(engine)`. Feed exactly 1,280 signed PCM16 little-endian samples every 80 ms. Process nonempty updates immediately. Call `finish()` only at the end of a turn. A fresh turn is required for the next request. Close the engine to stop its Node process.

## Consent-based local evaluation

Record only with the speaker's permission. Put 16 kHz mono PCM16 WAVs of up to 14 seconds and a UTF-8 JSONL file next to each other **outside the repository**. Author the ground truth before running inference. Example rows show the format.

```jsonl
{"file":"one.wav","target":["점수",true,"sum","none",0]}
{"file":"two.wav","target":["시간",false,"mean","gt",20]}
{"file":"other.wav","target":null}
```

```sh
python "$U/personal.py" "$M" "$D/private/local.jsonl"
```

`target` is [field, grouped by team, reduction, row comparison, threshold]. Allowed values are in [the audit](common.py). Use `null` only for out-of-domain requests. The command trims trailing silence by the published threshold and passes local data via a pipe for offline grading. It prints aggregates and does not write waveforms, paths, prompts, transcriptions or per-speaker outputs. The caller remains responsible for the original WAVs and manifest. Report speakers, devices, environment, spontaneous versus read speech and any exclusions separately. Never upload personal recordings for this test.

## Synthesize and replay the sealed test

Follow [the TTS setup](../REPRODUCE.md#synthetic-example-and-live-browser-test) including the pinned Supertonic 2 snapshot and FFmpeg. Neither the upstream models nor the generated WAVs are published here. Reuse the variables above. Keep the test cache separate from training and development.

```sh
python "$A/synthesize.py" "$D/supertonic-2" "$W/testwav" \
  "$A/demo.jsonl" "$U/data/holdout.jsonl" --jobs 2
python "$U/replay.py" "$M" "$W/testwav" "$U/data/holdout.jsonl" "$W/replay"
node "$U/report.mjs" "$U/data/holdout.jsonl" "$W/replay"
python "$U/audit.py" --test "$U/data/holdout.jsonl" --results "$W/replay"
python "$U/details.py" "$U/data/holdout.jsonl" "$W/replay"
```

Use an idle CPU for the timed replay. The replay creates a fresh results directory and rejects an existing output file. `--resume` is for a previously interrupted run with identical artifacts and intact JSONL rows. No generated audio or training caches are required for the regrade at the top of this page. Percentile pairs are median and p95, computed by nearest rank. The uncompressed trace contains synthetic ASR text. **Never use this publishing harness on private recordings.**

## Check the stream and the browser

```sh
python "$A/check_zipstream.py" "$M"
python "$U/check_incremental.py" "$M" "$W/testwav/example.wav"
python "$A/check_stream.py" "$M" --example "$W/testwav/example.wav"
python "$A/check_server.py" "$M" --example "$W/testwav/example.wav"
python "$A/serve.py" "$M" --example "$W/testwav/example.wav"
```

With that server running, in a second shell from the same directory, set `A`, `U`, `W` as before. Install the repository's development dependencies and Playwright Chromium if missing. You can point `CHROMIUM_PATH` to an installed Chromium binary.

```sh
node "$U/test_stage.mjs" http://127.0.0.1:8787 "$W/testwav/example.wav" "$W/stage.png"
node "$A/browser.mjs" http://127.0.0.1:8787 "$W/testwav/example.wav"
```

These tests use a **synthetic** microphone. The file and the browser microphone stream can differ in leading and trailing silence, resampling and audio processing. `teamMs`, `fieldMs` and `planMs` refer to received audio duration. `enteredBeforeStopMs`, `computedBeforeStopMs` and `stopToFinalMs` are elapsed browser test times. Negative leads mean the action happened after stop.

## Train and select on CPU

Keep using the same shell and an empty `$W` for a new training run. Allow several GB on disk and choose how many synth workers to run. Training scripts below are sequential. The reported experiment ran independent models concurrently on a four-core allocation and used a single compute thread per model. CPU times inside the training histories are cumulative process times at each logged epoch. They exclude the cost of creating speech and caching encoder features.

```sh
python -m pip install torch==2.8.0 --index-url https://download.pytorch.org/whl/cpu
mkdir -p "$W/old-fixtures" "$W/manifests"
B="$W/old-fixtures"
python "$A/synthesize.py" "$D/supertonic-2" "$B/wav" \
  "$A/goals.jsonl" "$A/extra.jsonl" "$A/demo.jsonl" --jobs 2
python "$A/features.py" "$M" "$B/wav" "$B/cache" "$A/goals.jsonl" "$A/extra.jsonl"

python "$U/make_data.py" --out "$W/manifests"
python "$U/extension.py" --out "$W/manifests/extension.jsonl"
for file in grow contrast extension; do
  diff "$U/data/$file.jsonl" "$W/manifests/$file.jsonl"
done
python "$U/prepare.py" "$M" "$D/supertonic-2" "$W" \
  "$U/data/grow.jsonl" "$U/data/dev.jsonl" "$U/data/contrast.jsonl" \
  "$U/data/extension.jsonl" --jobs 2
python "$U/transcripts.py" "$M" "$B" "$W" "$W/decoded.jsonl"
python "$U/jitter.py" "$M" "$W"
```

The older decoder-free caches are reused for 648 fitting examples. Their original format lacks exact sample lengths, so approximate training alignment for those clips uses the last observed encoder update plus 160 ms. No imputed times enter test scoring. The new 4,328 training and 120 development examples have exact sample counts. Rebuilding the data generators reads earlier benchmark texts for duplicate exclusion. The new holdout is never an input to fitting, development or selection.

```sh
python "$U/fit.py" "$B" "$W" "$W/old" --epochs 20 --kinds pool --stage old
python "$U/fit.py" "$B" "$W" "$W/small" --epochs 20 --kinds pool --stage 576,240
python "$U/fit.py" "$B" "$W" "$W/wait" --epochs 20 --kinds pool --stage 576,240 --wait-cut
python "$U/fit.py" "$B" "$W" "$W/full" --epochs 20 --absent
python "$U/fit.py" "$B" "$W" "$W/plain" --epochs 20 --kinds pool
python "$U/fit.py" "$B" "$W" "$W/parts" --epochs 20 --kinds slots --absent --reject-parts
python "$U/fit.py" "$B" "$W" "$W/balanced" --epochs 20 --kinds slots --absent --balance
python "$U/fit.py" "$B" "$W" "$W/targeted" --epochs 20 --kinds pool --reject-parts --balance
python "$U/guard_train.py" "$B" "$W" "$W/guard"
python "$U/guard_train.py" "$B" "$W" "$W/context" --context
python "$U/fit_text.py" "$W/decoded.jsonl" "$W/full/lexical"
```

The `old` run uses the first corpus with the larger pooling architecture. It is distinct from the published [42,897-parameter head](../model/training.json). The `small` stage takes 576 generated positives plus the first 240 contrast rows in addition to the original 648. `--absent` supplies weak labels for cues absent from negative requests. `--reject-parts` marks specific incompatible operations or bounds on negative training rows. `--balance` reweights by duration bucket within each class. `--context` splices acoustic prefixes or suffixes from other supported training utterances into a fraction of both classes. No adjustment applies to evaluation audio.

```sh
python "$U/baseline.py" > "$W/gates.json"
python "$U/compare_dev.py" "$W/cache" > "$W/v1dev.json"
python "$U/calibrate.py" "$W/cache" "$W/ablations.json" \
  "$W/old/pool" "$W/small/pool" "$W/wait/pool"
python "$U/screen.py" "$W" "$W/configs.json" "$M" "$B/wav/example.wav" \
  full/pool full/gru full/causal full/slots plain/pool parts/slots balanced/slots \
  targeted/pool --guards guard context
python "$U/export.py" "$W" "$W/refit"
python "$U/verify_export.py" "$W/refit/model" "$W" "$W/refit/results/streams.json"
python "$U/parity.py" "$W/cache" "$W/full/pool" "$W/full/gru" "$W/full/causal" \
  "$W/full/slots" "$W/plain/pool" "$W/parts/slots" "$W/balanced/slots" "$W/targeted/pool"
python "$U/guard.py" "$W/guard" "$W/cache"
python "$U/guard.py" "$W/context" "$W/cache"
python "$U/cues.py" "$W/cache" "$W/refit/results/selection.json" "$W/refit/results/cues.json" \
  "$W/old/pool" "$W/small/pool" "$W/wait/pool" "$W/plain/pool" "$W/full/pool" \
  "$W/full/slots" "$W/full/gru" "$W/full/causal" "$W/parts/slots" \
  "$W/balanced/slots" "$W/targeted/pool"
```

Keep a refit separate from the published model. Compare audio checksums, selected epochs, logits and decisions before interpreting a changed speed. Numerical libraries, processor instructions and binary versions can change results. The inference-only path needs no training framework. The previous checkpoint and the selected checkpoints use NumPy arrays with pickle loading disabled.

## Natural read-speech control

[Google FLEURS](https://huggingface.co/datasets/google/fleurs/tree/70bb2e84b976b7e960aa89f1c648e09c59f894dd/data/ko_kr) is credited to the FLEURS authors, Conneau et al. See [the paper](https://arxiv.org/abs/2205.12446) and [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). `negatives.py` verifies the archive checksum, decodes Korean public read speech to mono PCM16, keeps 2–12 s files and sorts by a fixed salted name hash to take 64 examples. No audio, transcripts or source filenames are redistributed here.

```sh
python -m pip install soundfile==0.14.0
curl --fail --location \
  'https://huggingface.co/datasets/google/fleurs/resolve/70bb2e84b976b7e960aa89f1c648e09c59f894dd/data/ko_kr/audio/test.tar.gz' \
  --output "$W/fleurs-ko-test.tar.gz"
python "$U/negatives.py" "$M" "$W/fleurs-ko-test.tar.gz" "$W/fleurs.json"
diff "$U/results/fleurs.json" "$W/fleurs.json"
```

This measures unintended records apps during unrelated speech. It cannot estimate correct activation on a spoken app request. No machine-generated voices enter this control.
