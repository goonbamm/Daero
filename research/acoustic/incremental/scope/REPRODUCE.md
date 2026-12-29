# Reproduce the scope checks on CPU

Use the repository root on `research/scale`. No remote job or GPU is involved. [Study design in Korean](DESIGN.ko.md) · [All development settings](results/GRID.ko.md).

## Verify the table offline

Python 3.12 is sufficient to reassemble the tables from the archived sweep files. This check verifies checkpoint IDs and duplicated controls. It does not retrain a detector.

```sh
A=research/acoustic
U="$A/incremental"
V="$U/context"
J="$U/agreement"
K="$U/scope"
R=$(mktemp -d)
python "$K/review.py" "$K/results" > "$R/GRID.ko.md"
cmp "$R/GRID.ko.md" "$K/results/GRID.ko.md"
```

## Build the additional clips

The [previous training recipe](../context/REPRODUCE.md#refit-the-heads) sets up PyTorch, NumPy, the frozen streaming Korean Zipformer, FFmpeg, Supertonic 2 and the two earlier speech feature directories. Use `M` for the pinned Zipformer directory, `TTS` for the pinned Supertonic 2 snapshot, `OLD` for the first training directory containing `wav` and `cache`, and `W` for the later directory containing `wav`, `cache` and `jitter`. Prepare those inputs outside the checkout. Use the full set of 4,976 fitting examples and the 144 original and shifted development examples. Do not add a previously released holdout to a fitting set.

```sh
export OMP_NUM_THREADS=1 OPENBLAS_NUM_THREADS=1 MKL_NUM_THREADS=1
python "$K/pairs.py" "$R/pairs.jsonl"
cmp "$R/pairs.jsonl" "$K/data/pairs.jsonl"
python "$U/prepare.py" "$M" "$TTS" "$W" "$K/data/pairs.jsonl" --jobs 2
python "$K/verify_data.py" "$W" > "$R/pair-audit.json"
cmp "$R/pair-audit.json" "$K/results/pair-audit.json"
```

This creates 960 deterministic synthetic fixtures, including 192 development clips. The two sides of each pair share a speaker. The six training voices are absent from the paired development set. The [PCM audit](results/pair-audit.json) checks all hashes, including byte equality between each new waveform and the corresponding feature cache signature. The manifests use seeds for synthesis. File digests can differ across software versions and CPU architectures. Only hashes, scores, scripts and synthetic text are stored here.

## Train the five controls

Use empty output paths. All paths below are private work folders. Checkpoints for unsuccessful configurations stay there. The old detector uses its original AUROC-based selection. The two triplet runs use the last epoch. The two temporal detectors select a checkpoint using the original and paired development sets. No retired test utterance participates in the loss or checkpoint selection.

```sh
python "$K/fit_guard.py" "$OLD" "$W" "$R/guard"
python "$K/fit_pairs.py" "$OLD" "$W" "$R/paired" --rank 0
python "$K/fit_pairs.py" "$OLD" "$W" "$R/ranking" --rank 0.5
python "$K/fit_local.py" "$OLD" "$W" "$R/pooled"
python "$K/fit_local.py" "$OLD" "$W" "$R/marked" --localize
for name in pooled marked
do
  python "$K/check_local.py" "$R/$name" "$W"
done
```

The first two paired runs have identical examples and parameter counts. Their relative loss differs. The local detector has six taps into 36-dimensional projected features. During training, only the marked setting restricts **where the main detector has to fire on a negative**. The training-time auxiliary classifiers are removed on export. During inference both local variants use every incoming frame. The equivalence check compares NumPy streaming updates and a PyTorch batch computation, including the final flush of every original and paired development item.

## Score all settings

Follow the [second](../context/REPRODUCE.md#replay-the-two-sealed-cohorts) and [third](../agreement/REPRODUCE.md) synthesis recipes. Point `SECOND_WAV` and `THIRD_WAV` at their respective WAV directories. Use the same [FLEURS archive](../REPRODUCE.md#natural-read-speech-control). Google's FLEURS, Conneau et al., is distributed under [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). No human recordings are redistributed. The hash checks reject a different recording, even if the filename matches.

```sh
python "$J/retired.py" "$M" "$SECOND_WAV" "$W/fleurs-ko-test.tar.gz" "$R/second"
python "$K/archive.py" "$M" "$THIRD_WAV" "$W/fleurs-ko-test.tar.gz" "$R/third"
for name in guard paired ranking pooled marked
do
  python "$K/assess.py" "$W" "$R/second" "$R/$name" --third "$R/third" > "$R/$name.json"
  cp "$R/$name/history.json" "$R/$name-history.json"
done
python "$K/review.py" "$R" > "$R/recomputed.md"
cmp "$K/results/GRID.ko.md" "$R/recomputed.md"
```

These sweeps reuse acoustic frames and assume 40 ms per intermediate computation. Development counts describe agreement of the five predicted values, with the same temporal decisions as the local runtime. None is a new VM, browser or latency measurement. A correction made using any of these counts requires a subsequent independent evaluation.

## Final choice and streaming equivalence

Run these steps immediately after the sweeps above. The original training directories and the generated WAV files are unchanged. Use any earlier copy of the pinned [demo](../../demo.jsonl) at `THIRD_WAV/example.wav`. The final choice and the four alternatives were fixed before collecting any fourth-round requests.

```sh
python "$K/finish.py" "$W" "$R/second" "$R/third" "$R/marked" > "$R/finish.json"
cmp "$K/results/finish.json" "$R/finish.json"
cmp "$K/model/scope.npz" "$R/marked/guard.npz"
python "$K/serve_check.py" "$W" "$R/second" "$R/third" "$M" "$THIRD_WAV/example.wav" > "$R/streaming.json"
cmp "$K/results/streaming.json" "$R/streaming.json"
```

Reproduction of floating-point training and its binary digest requires a matching stack and CPU. The equivalence test uses the **published** weights to check the actual runtime against decisions on development examples, plus one demonstration and silence. Its 17,383 updates are not additional test examples.

## Try a microphone locally

For this section only, install the [microphone dependencies and pinned Zipformer](../../REPRODUCE.md#microphone). No PyTorch, synthesis engine, GPU or training data are required. Use the variables at the top of this document and `M` for that model directory. Start the server on the same computer as the browser.

```sh
export OPENBLAS_NUM_THREADS=1 MKL_NUM_THREADS=1 OMP_NUM_THREADS=1
python "$A/serve.py" "$M" --scope
```

Open [the staged profile](http://127.0.0.1:8787/?mode=staged&denoise=off) in Chromium. Give the page microphone access after pressing **마이크 시작**. Say “팀별로 점수를 기록하고 합계를 보여 줘.” Type a team and a score as the input fields become available. Press **입력 종료** to stop explicitly or try [automatic stop](http://127.0.0.1:8787/?mode=staged&denoise=off&end=auto). Silence is counted toward the 14-second cap. The explicit `denoise=off` preference now applies to *all* three input paths to keep comparisons consistent. Browsers can ignore it. Omitting that preference keeps the browser's defaults. The server does not save speech, transcripts or entries. Stop it with Ctrl+C.

For [consented local recordings](../REPRODUCE.md#consent-based-local-evaluation) in a private folder outside this checkout, use the following command with the path to your own manifest. Only aggregate results are printed. Do not upload the recordings.

```sh
python "$U/personal.py" "$M" "$D/private/local.jsonl" --scope
```

## Regrade without regenerating speech

Start at the repository root using the variables in the first section. A fresh output directory avoids modifying published results. Node 22 or later suffices for the VM, the open-goal decisions and the offline viewer. The second block uses Python with the microphone dependencies, including ONNX Runtime, but does not open the encoder. Use the commit that published the trial if you have changed any hashed code.

```sh
B=$(mktemp -d)
cp "$K/results/environment.json" "$K/results/runs.jsonl.gz" "$K/results/free.json.gz" "$B/"
node --test "$A/grade.test.mjs" "$U/judge.test.mjs" "$K/align.test.mjs"
node "$U/report.mjs" "$K/data/holdout.jsonl" "$B"
node "$U/inspect/make.mjs" "$K/data/holdout.jsonl" "$B" "$B/replay.html"
node "$V/open_report.mjs" "$K/data/free.jsonl" "$K/model" "$B"
for f in summary.json cases.jsonl replay.html free-summary.json FREE.ko.md
do
  cmp "$K/results/$f" "$B/$f"
done
```

```sh
python "$K/trial4.py" --manifest "$K/data/holdout.jsonl" --results "$B" > "$B/audit.json"
python "$U/details.py" "$K/data/holdout.jsonl" "$B" --calibration "$J/data/holdout.jsonl"
python "$K/language4.py" "$K/data/holdout.jsonl" "$B" > "$B/language.json"
python "$K/diagnose.py" > "$B/diagnose.json"
cmp "$K/results/diagnose.json" "$B/diagnose.json"
for f in audit.json details.json CASES.ko.md language.json
do
  cmp "$K/results/$f" "$B/$f"
done
```

Regrading verifies the saved timing trace. It does not measure the local machine. The program tests check several input sequences including boundary values and undo. See [the grader](../../grade.mjs) for the exact interface accepted.

## Replay the fourth trial from audio

Use the [pinned Supertonic 2 release](../../REPRODUCE.md#synthetic-example-and-live-browser-test), FFmpeg, Korean Zipformer and the published heads. No earlier WAV files are required. Keep all data outside this checkout and avoid other CPU work while `trial4.py` is timing. The first synthesis pass also creates the warm-up example.

```sh
export OPENBLAS_NUM_THREADS=1 MKL_NUM_THREADS=1 OMP_NUM_THREADS=1
T=$(mktemp -d)
python "$A/synthesize.py" "$TTS" "$T/wav" "$A/demo.jsonl" \
  "$K/data/holdout.jsonl" "$K/data/free.jsonl" --jobs 2
python "$K/trial4.py" --manifest "$K/data/holdout.jsonl" \
  --zipformer "$M" --wav "$T/wav" --out "$T/run"
node "$U/report.mjs" "$K/data/holdout.jsonl" "$T/run"
python "$K/trial4.py" --manifest "$K/data/holdout.jsonl" --results "$T/run"
python "$U/details.py" "$K/data/holdout.jsonl" "$T/run" --calibration "$J/data/holdout.jsonl"
python "$K/language4.py" "$K/data/holdout.jsonl" "$T/run" > "$T/run/language.json"
node "$U/inspect/make.mjs" "$K/data/holdout.jsonl" "$T/run" "$T/run/replay.html"
python "$K/unassigned.py" --zipformer "$M" --wav "$T/wav" --main "$T/run" --out "$T/run"
node "$V/open_report.mjs" "$K/data/free.jsonl" "$K/model" "$T/run"
python "$K/contrast.py" "$M" "$T/wav" "$T/run" "$T/contrast.json"
```

Only use `--resume` on `trial4.py` if interrupted with complete rows and the same input and environment hashes. A new timing run can change the exact lead times and p95. The separate contrast check reads the same PCM once per utterance. It verifies both published decision sequences against the saved predictions and compares the two changes separately without timing.

## Unrelated human read speech

Use the [pinned FLEURS Korean archive](../REPRODUCE.md#natural-read-speech-control) in `W`. Of 95 files over 12 seconds and at most 14 seconds, the third study used the first 19. The fourth study takes the next 64 in the same hash order. This is a false-activation control only. It contains no labeled human requests. The aggregate table and clip digests contain no waveforms.

```sh
python "$K/control.py" "$M" "$W/fleurs-ko-test.tar.gz" "$T/longer.json"
cmp "$T/longer.json" "$K/results/longer.json"
```

## Regrade the browser capture

The fixed [sample](MIC.ko.md) and [measurement notes](CAPTURE.ko.md) cover 24 synthetic WAVs and three independent browser sessions per WAV. Run this offline check with the published source revision. No browser, microphone, Python environment or model download is needed. It checks the recorded source hashes, compares the reference PCM digests against both CPU archives, and executes the programs from each visible state.

```sh
node --test "$K/align.test.mjs" "$K/last_active.test.mjs"
node "$K/mic_report.mjs" "$K/results/capture.jsonl.gz" "$K/results" > "$B/capture.json"
cmp "$B/capture.json" "$K/results/capture.json"
node "$K/last_active.mjs" "$K/results" > "$B/active.json"
cmp "$B/active.json" "$K/results/active.json"
```

## Measure Chromium again

Use the WAV files in `T/wav` and both CPU archives in `T/run` from the audio replay section. Install repository dependencies with `npm ci`. Use a local Chromium via `CHROMIUM_PATH` or install the Playwright Chromium build. First start the local servers in two separate terminals using the same one-thread settings as above.

```sh
python "$A/serve.py" "$M" --scope --example "$T/wav/example.wav" --port 18644
```

```sh
python "$A/serve.py" "$M" --agreement --example "$T/wav/example.wav" --port 18645
```

Now run the device check in a third terminal. Chromium reads only generated WAV files as a fake capture device. No real microphone input is requested. Wait for any other timing or synthesis processes to exit before capture. The two commands create fresh output paths and will refuse to overwrite existing captures.

```sh
NEW=http://127.0.0.1:18644
OLD_SERVER=http://127.0.0.1:18645
node "$K/microphone.mjs" "$NEW" "$OLD_SERVER" "$T/wav" "$T/demo.jsonl" --smoke
node "$K/mic_report.mjs" "$T/demo.jsonl" "$T/run" --smoke
node "$K/microphone.mjs" "$NEW" "$OLD_SERVER" "$T/wav" "$T/capture.jsonl"
node "$K/mic_report.mjs" "$T/capture.jsonl" "$T/run" > "$T/capture.json"
```

Only a technical interruption warrants `--resume` with the same code, completed lines and identical input WAVs. The command appends after the last completed session. Use Ctrl+C in each server terminal when finished. Resampling, system load, endpoint time and observed frames can vary. For an additional virtual microphone and an in-progress edit, run the following against the same first server.

```sh
node "$A/endpoint/browser.mjs" "$NEW" "$T/wav/example.wav"
node "$U/test_stage.mjs" "$NEW" "$T/wav/example.wav" "$T/example.png" --denoise-off
```
