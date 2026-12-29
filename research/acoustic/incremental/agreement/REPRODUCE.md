# Reproduce Daero's third streaming trial

Run from the repository root with Node ≥22 and Python 3.12. Use a fresh output directory for each run. The two trained heads and all transcript controls come from [the second trial](../context/model). No training, accelerator, API key or additional learned parameters are needed.

## Verify the published decisions offline

With Node alone, the first block replays the VM, recomputes the six gates, regenerates 1,260 decisions and builds the offline trace viewer. The second block verifies the hashes and action-level comparisons using Python. The numerical and streaming scripts use the dependencies in [the microphone setup](../../REPRODUCE.md#microphone). No model or WAV download is needed for regrading. Earlier versions of the source code may have different hashes. Check out the commit that published the results when reproducing an old report.

```sh
A=research/acoustic
U="$A/incremental"
V="$U/context"
J="$U/agreement"
R=$(mktemp -d)
cp "$J/results/runs.jsonl.gz" "$J/results/environment.json" "$R/"
node --test "$A/grade.test.mjs" "$U/judge.test.mjs"
node "$U/report.mjs" "$J/data/holdout.jsonl" "$R"
node "$U/inspect/make.mjs" "$J/data/holdout.jsonl" "$R" "$R/replay.html"
for f in summary.json cases.jsonl replay.html
do
  cmp "$J/results/$f" "$R/$f"
done
```

```sh
python "$J/study.py" --manifest "$J/data/holdout.jsonl" --results "$R" > "$R/audit.json"
python "$U/details.py" "$J/data/holdout.jsonl" "$R" --calibration "$V/data/holdout.jsonl"
python "$J/overlap.py" "$J/data/holdout.jsonl" "$R" > "$R/language.json"
for f in audit.json details.json CASES.ko.md language.json
do
  cmp "$J/results/$f" "$R/$f"
done
```

The previous holdout is intentionally passed as calibration data. It contains all 120 meanings. Of those, 24 are absent from the 4,976-utterance training set. All 120 meanings informed development of this policy.

## Use a local microphone

Keep the variables above. Follow [the microphone installation instructions](../../REPRODUCE.md#microphone) through the Korean Zipformer download. The example assumes `M="$D/zip-stream"`. Stop any other server listening on port 8787.

```sh
export OPENBLAS_NUM_THREADS=1 OMP_NUM_THREADS=1 MKL_NUM_THREADS=1
python "$A/serve.py" "$M" --agreement
```

Open [the opt-in profile](http://127.0.0.1:8787/?mode=staged&denoise=off) in Chromium on the same machine. Press **마이크 시작**, speak, then press **입력 종료**. Each turn lasts up to 14 seconds. The `denoise=off` query asks the browser to disable noise suppression. Omit it for the normal browser setting. The server keeps no microphone recording or application history. Use Ctrl+C to stop it. Use `--head "$V/model"` instead of `--agreement` for the previous experiment. The public demo and the default server profile keep their original behavior.

For consenting speakers with local mono 16 kHz PCM16 WAV files, use [the private manifest format](../REPRODUCE.md#consent-based-local-evaluation). The command prints only aggregate results. The caller must protect the local files.

```sh
python "$U/personal.py" "$M" "$D/private/local.jsonl" --agreement
```

## Replay the sealed synthetic trial on CPU

Install the pinned [Supertonic 2 snapshot, FFmpeg and Python packages](../../REPRODUCE.md#synthetic-example-and-live-browser-test) in a local workspace outside the checkout. The published test ran with each numerical library limited to one thread. Wait for synthesis and unrelated CPU jobs to end before timing. Run all commands from the repository root.

```sh
T="$D/agreement-trial"
mkdir -p "$T"
python "$A/synthesize.py" "$D/supertonic-2" "$T/wav" \
  "$A/demo.jsonl" "$J/data/holdout.jsonl" --jobs 2
python "$J/check_finish.py" "$M" "$T/wav/example.wav"
python "$J/checks.py" "$M" "$T/wav/example.wav"
python "$J/study.py" --manifest "$J/data/holdout.jsonl" \
  --zipformer "$M" --wav "$T/wav" --out "$T/run"
node "$U/report.mjs" "$J/data/holdout.jsonl" "$T/run"
python "$J/study.py" --manifest "$J/data/holdout.jsonl" --results "$T/run"
python "$U/details.py" "$J/data/holdout.jsonl" "$T/run" --calibration "$V/data/holdout.jsonl"
python "$J/overlap.py" "$J/data/holdout.jsonl" "$T/run" > "$T/run/language.json"
node "$U/inspect/make.mjs" "$J/data/holdout.jsonl" "$T/run" "$T/run/replay.html"
```

Use `--resume` only if the primary run was interrupted and all saved input and environment hashes still match. The scheduler accounts for the measured work at each packet and any backlog. It does not wait out each 80 ms interval. A separate browser exercise below plays the audio at actual speed. Timing, sustained early readiness and p95 can vary on a different run, even with identical logits.

## Unrelated human read speech

Download the pinned [Korean FLEURS test archive](../REPRODUCE.md#natural-read-speech-control) and use `W` for the folder containing it. The two length bands are reported separately. The 2–12 second cohort contains all remaining 45 recordings after the original 128. The longer cohort contains the first 19 of 95 files over 12 seconds and at most 14 seconds, under the same hash ordering. These are ordinary readings, with no labeled human app-request positives.

```sh
python "$J/read_control.py" "$M" "$W/fleurs-ko-test.tar.gz" "$T/fleurs.json"
python "$J/read_control.py" "$M" "$W/fleurs-ko-test.tar.gz" "$T/longer.json" --longer
cmp "$J/results/fleurs.json" "$T/fleurs.json"
cmp "$J/results/longer.json" "$T/longer.json"
```

Google FLEURS, Conneau et al., [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). Audio was decoded to 16 kHz mono PCM16. The reports contain inclusion hashes, lengths and outcomes only.

## Reproduce the development comparisons

Use the [previous development setup](../context/REPRODUCE.md#refit-the-heads) for the 144 original and shifted development caches in `W`. Only the normal and shifted development examples are needed, with the already published model. Generate the second trial audio as described [there](../context/REPRODUCE.md#replay-the-two-sealed-cohorts) and point `OLD_WAV` at its WAV directory. Its 180 examples and FLEURS positions 65–128 are **development inputs** here. The current trial's new examples never enter this cache.

```sh
python "$J/retired.py" "$M" "$OLD_WAV" "$W/fleurs-ko-test.tar.gz" "$T/retired"
python "$J/calibrate_agreement.py" "$W" "$T/retired" > "$T/development.json"
cmp "$J/results/development.json" "$T/development.json"
python "$J/checks.py" "$M" "$T/wav/example.wav" --work "$W"
```

The archived comparison lists 34 explicit configurations. The policy was chosen after inspecting development outcomes. Reproducing the table does not imply that the entire exploratory process was a preregistered optimization.
## Browser tests at playback speed

Install the repo's development dependencies and Playwright Chromium. Set `CHROMIUM_PATH` if using a system Chromium executable. These tests open headless test instances. They never request the physical microphone. Keep `A`, `U`, `V`, `J`, `T` and `M` set in each terminal and shut down other CPU jobs before measuring.

First run the two local server processes in separate terminals. Both stay on the loopback interface. The second server serves the previous profile. The tests below visit one page at a time.

```sh
python "$A/serve.py" "$M" --agreement --example "$T/wav/example.wav" --port 18644
```

```sh
python "$A/serve.py" "$M" --head "$V/model" --example "$T/wav/example.wav" --port 18645
```

In a third terminal, run the fake-microphone regression and the paced browser check. The latter takes several minutes. Use a new output path for each attempt.

```sh
node "$U/test_stage.mjs" http://127.0.0.1:18644 "$T/wav/example.wav" "$T/demo.png" --denoise-off
node "$J/browser.mjs" http://127.0.0.1:18644 http://127.0.0.1:18645 \
  "$T/wav" "$T/live.json"
node "$J/verify_browser.mjs" "$T/run" "$T/live.json"
node "$U/inspect/check.mjs" "$T/run/replay.html" "$T/inspection"
```

Stop both servers with Ctrl+C. The archived results can also be checked offline without opening either server.

```sh
node "$J/verify_browser.mjs" "$J/results" "$J/results/live.json"
```

The [selection plan](BROWSER.ko.md) fixes 18 utterances before the primary run. Playwright supplies the chosen WAV at the local `/example.wav` route. All computation runs through the real servers. The page schedules 80 ms sends at playback speed. For the original timer and event format use [the archived code](https://github.com/goonbamm/Daero/tree/4a3ebcca1a0d86f2b5f5a20545e285e7ccce50eb/research/acoustic/incremental/agreement). Current runs use [absolute playback deadlines](../../endpoint/README.md) and log the time of each send. A browser timestamp records the start call, each send, and each animation frame where the screen state changed. The final time comes from the first such frame after the stream has settled. A second check verifies the byte-for-byte padded WebSocket data, the original PCM digest, the actions available and VM behavior for the emitted programs. It also checks that the final visible source matches the received source.

This exact-label browser test requires an **추가** button along with a VM pass. A correct VM using a different action label is counted separately under `vmPass`. After the last time sample the test enters 47, adds that row and checks that a displayed number or table cell contains 47. The action check is additional evidence and does not change the recorded times.

## Secondary checks

For attribution, reuse the third trial's sealed WAVs and matching `runs.jsonl.gz`. This auxiliary pass runs the encoder once and checks both boundary conditions on common features. It does not measure serving speed. The two original endpoints must reproduce the published prediction at every step. The other variants are compared by exact five-value prediction only.

```sh
python "$J/components.py" "$M" "$T/wav" "$T/run" "$T/components.json"
cmp "$J/results/components.json" "$T/components.json"
```

For the separate [unrestricted-goal diagnostic](OPEN.ko.md), point `OLD_WAV` at the second trial's directory containing the 36 original free-goal WAVs. No additional synthesis is needed. The control planners see all transcript updates and the final transcript. The two typed controls see the entire clean text once. The goal is to inspect what was offered, including non-program widgets that the five-value records test cannot assess.

```sh
python "$J/free_routes.py" "$M" "$OLD_WAV" "$T/open-audio.json"
node "$J/free_routes.mjs" "$T/open-audio.json" "$T/open-specs.json"
cmp "$J/results/open-audio.json" "$T/open-audio.json"
cmp "$J/results/open-specs.json" "$T/open-specs.json"
node "$J/free_actions.mjs" "$T/open-specs.json" > "$T/open-actions.json"
cmp "$J/results/open-actions.json" "$T/open-actions.json"
node "$J/free_inventory.mjs" "$T/open-specs.json" "$T/open-actions.json" > "$T/free-inventory.json"
cmp "$J/results/free-inventory.json" "$T/free-inventory.json"
```
