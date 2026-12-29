# Reproduce the second Korean streaming trial

Use the repository root, Python 3.12, Node ≥22, and local directories outside the checkout. Never rerun a fitting job over a published model. All six online paths process the same mono PCM packets. The three direct paths use only the fixed encoder and the acoustic states. The transcript, character and combined paths additionally run greedy ASR.

## Regrade without recordings or pretrained weights

The VM and summary checks run in Node. The integrity and numerical checks use Python and NumPy. For the latter, use the virtual environment from the [microphone instructions](../../REPRODUCE.md#microphone). The example below uses a clean directory for regenerated reports.

```sh
A=research/acoustic
U="$A/incremental"
V="$U/context"
R=$(mktemp -d)
cp "$V/results/runs.jsonl.gz" "$V/results/free.json.gz" "$V/results/environment.json" "$R/"
node --test "$A/grade.test.mjs" "$U/judge.test.mjs"
node "$U/report.mjs" "$V/data/holdout.jsonl" "$R"
node "$V/open_report.mjs" "$V/data/free.jsonl" "$V/model" "$R"
node "$U/inspect/make.mjs" "$V/data/holdout.jsonl" "$R" "$R/replay.html"
python "$V/trial.py" --manifest "$V/data/holdout.jsonl" --results "$R" > "$R/audit.json"
python "$V/open_goals.py"
python "$U/details.py" "$V/data/holdout.jsonl" "$R" --calibration "$V/data/dev.jsonl"
python "$V/language.py" "$V/data/holdout.jsonl" "$R" > "$R/language.json"
for f in summary.json cases.jsonl audit.json details.json CASES.ko.md language.json replay.html free-summary.json FREE.ko.md
do
  cmp "$V/results/$f" "$R/$f"
done
```

Open `$R/replay.html` locally to inspect the timing of any of the 180 trials. It embeds the observed decisions, provisional fields and recognized text as data. It never needs microphone permission, an internet connection, the original recordings or execution of generated source code. The time cursor follows the last response ready at each instant. A wrong provisional field can appear in red even when the wrong executable preview count is zero.

## Run the local microphone

Follow the [original microphone setup](../../REPRODUCE.md#microphone) through downloading the Korean Zipformer. Keep `A`, `D`, `M` and the Python environment from those instructions. If the original server is running, stop it before starting this one.

```sh
U="$A/incremental"
V="$U/context"
export OPENBLAS_NUM_THREADS=1 OMP_NUM_THREADS=1 MKL_NUM_THREADS=1
python "$A/serve.py" "$M" --head "$V/model"
```

Open [the staged profile](http://127.0.0.1:8787/?mode=staged&denoise=off) on the same computer. Press **마이크 시작**, say “팀별로 점수를 기록하고 합계를 보여 줘”, and press **입력 종료**. Stop the server after use. The profile requests that the browser disable noise suppression. The browser may ignore this hint. Omit `&denoise=off` to use the default browser setting. The local server also offers the original direct and ASR modes for comparison. Omitting `--head` restores the [first staged checkpoint](../model/config.json). The original `/` path and public Pages application are unchanged.

The browser renders provisional input and executable drafts during speech. A draft protected by edits can remain visible even when the final model abstains. The browser regression therefore checks both row preservation and the final VM result. The 14-second limit includes all silence. Nothing from the microphone is persisted by this application. Real-world devices, spontaneous speech, other languages and noisy rooms need separate validation.

## Replay the two sealed cohorts

Use a directory outside the repository, including the [pinned Supertonic 2 snapshot, FFmpeg and dependencies](../../REPRODUCE.md#synthetic-example-and-live-browser-test). Set `A`, `M`, `D`, `U` and `V` as above. Use a fresh output directory for each trial. The published results were measured with one numerical thread per library, one path at a time and no other training or synthesis occupying the CPU. Leave the defaults for the primary trial unchanged.

```sh
T="$D/context-trial"
mkdir -p "$T"
python "$A/synthesize.py" "$D/supertonic-2" "$T/wav" \
  "$A/demo.jsonl" "$V/data/holdout.jsonl" "$V/data/free.jsonl" --jobs 2
python "$V/trial.py" --manifest "$V/data/holdout.jsonl" \
  --zipformer "$M" --wav "$T/wav" --out "$T/run"
node "$U/report.mjs" "$V/data/holdout.jsonl" "$T/run"
python "$V/trial.py" --manifest "$V/data/holdout.jsonl" --results "$T/run"
python "$U/details.py" "$V/data/holdout.jsonl" "$T/run" --calibration "$V/data/dev.jsonl"
python "$V/language.py" "$V/data/holdout.jsonl" "$T/run" > "$T/run/language.json"
python "$V/open_goals.py" --zipformer "$M" --wav "$T/wav" \
  --main "$T/run" --out "$T/run"
node "$V/open_report.mjs" "$V/data/free.jsonl" "$V/model" "$T/run"
node "$U/inspect/make.mjs" "$V/data/holdout.jsonl" "$T/run" "$T/run/replay.html"
```

The first run generates `runs.jsonl`. The Node grader also writes a compressed copy. Use `--resume` only to resume an interrupted primary run with intact matching environment and input hashes. A newly measured p95 or RTF will vary. Stable early execution also depends on that machine's actual processing time. The free goals use the three acoustic paths without the transcript decoder loaded. The coverage labels and reasons were assigned before inference. The separate open trial makes no speed claim.

## Browser regression and read speech

```sh
python "$U/check_incremental.py" "$M" "$T/wav/example.wav" --head "$V/model"
python "$A/check_server.py" "$M" --example "$T/wav/example.wav"
python "$A/serve.py" "$M" --example "$T/wav/example.wav" --head "$V/model"
```

In a second terminal at the repository root, set the same shell variables. Use the repository's development dependencies and Playwright Chromium, or set `CHROMIUM_PATH` to the installed Chromium executable. Both checks run against synthetic data. The normal microphone button in a browser you open yourself requests access to your own microphone.

```sh
node "$U/test_stage.mjs" http://127.0.0.1:8787 "$T/wav/example.wav" \
  "$T/stage.png" --denoise-off
node "$U/inspect/check.mjs" "$T/run/replay.html" "$T/inspection"
```

For the unrelated read-speech check, use the [download and attribution details for FLEURS](../REPRODUCE.md#natural-read-speech-control). Set `W` to the directory containing the original archive. Google FLEURS, Conneau et al., [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). We decode to 16 kHz mono PCM16, retain 2–12 second clips and use positions 65–128 after the same deterministic ordering. No audio, transcript or source filename is redistributed.

```sh
python "$U/negatives.py" "$M" "$W/fleurs-ko-test.tar.gz" "$T/fleurs.json" \
  --offset 64 --head "$V/model" --previous "$U/model"
diff "$V/results/fleurs.json" "$T/fleurs.json"
```

## Refit the heads

The head code uses PyTorch 2.8.0 CPU. Inference requires only the exported arrays, the streaming encoder and the normal runtime. For a fresh run, first build the original 648 training fixtures (`B`) and previous growth, contrast and extension caches (`W`) as in [the first study](../REPRODUCE.md#train-and-select-on-cpu). The earlier dev and test data are unnecessary for fitting. The previous training templates are used by the ablations. The development scripts verify that previous prompts cannot overlap a newly generated training utterance.

```sh
python "$V/check_channels.py"
python "$V/situations.py" --out "$T/situations.jsonl"
python "$V/implicit.py" --out "$T/implicit.jsonl"
cmp "$T/situations.jsonl" "$V/data/situations.jsonl"
cmp "$T/implicit.jsonl" "$V/data/implicit.jsonl"
python "$U/prepare.py" "$M" "$D/supertonic-2" "$W" \
  "$V/data/dev.jsonl" "$V/data/situations.jsonl" "$V/data/implicit.jsonl" --jobs 2
python "$V/splits.py" "$M" "$W"
python "$V/train3.py" "$B" "$W" simple pool --classic
python "$V/train3.py" "$B" "$W" simple pool --intermediate
for kind in pool channels gru slots guard
do
  python "$V/train3.py" "$B" "$W" simple "$kind"
done
python "$V/train3.py" "$B" "$W" separated pool
python "$V/train3.py" "$B" "$W" absent pool
python "$V/matched.py" "$B" "$W" "$M"
python "$V/rank3.py" "$B" "$W" "$M" "$B/wav/example.wav" "$T/export" \
  round3/simple/pool round3/separated/pool round3/simple/channels \
  round3/absent/pool round3/simple/slots round3/simple/gru --guard round3/simple/guard
python "$V/trial.py" --head "$T/export/model"
```

The original training caches store only the number of streaming frames before the flush. The old 648 examples therefore use approximate durations for training targets. Exact audio lengths are used everywhere in the scored tests. The published run reused prior greedy decodings for identical files by passing `--reuse "$W/decoded.jsonl"` to `matched.py`. It checks PCM digests. Use this option only with the same encoder, decoder, joiner and token files. Checkpoints depend on the library versions and CPU. Inspect the training histories and logits before treating any refit as equivalent.
