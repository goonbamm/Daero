# Reproduce the CPU experiment

Start at the repository root on `research/scale`. Use Node 22 or later, Python 3.12 and a fresh directory outside the checkout. The recorded run used Node 24.22.3, Python 3.12.14, FFmpeg 7.1.5, Linux x86-64 and a Xeon Platinum 8573C. See [versions and model hashes](results/environment.json). The local microphone demo only needs the first section.

## Microphone

**Quick start for the three-way check.** Use Node 22+ and [uv](https://docs.astral.sh/uv/getting-started/installation/) on the same computer as Chromium. From this checkout, run the first command once. Open `http://127.0.0.1:8787/check` or `http://127.0.0.1:8787/?mode=staged`. Stop with Ctrl+C before using another command.

```sh
uv run research/acoustic/try_voice.py --download
# Subsequent starts with the same Python, package and model caches
uv run --offline research/acoustic/try_voice.py
```

The [launcher](try_voice.py) uses pinned inline requirements. It fetches missing model files from the [Korean Zipformer snapshot](https://huggingface.co/k2-fsa/sherpa-onnx-streaming-zipformer-korean-2024-06-16/tree/84fd200583460a3adb7f68b8dd6a740359a775ff) only with `--download`, verifies file sizes and SHA-256 hashes and refuses to replace unexpected files. The four files total 132,455,211 bytes. Cache root is `$XDG_CACHE_HOME/daero` or `~/.cache/daero`. To reuse a manual installation, pass `--model-dir "$M"`. Add `--verify-only` to check without starting the server. Run `python3.12 research/acoustic/test_try_voice.py` for offline installer tests with tiny fixtures.

**Manual setup for individual experiments.** Use this option for the following research commands. It sets `A`, `D`, `M` and the active Python environment. For the three-way check add `--checkup` to the last line.

```sh
python3.12 -m venv ../daero-voice-env
. ../daero-voice-env/bin/activate
export OPENBLAS_NUM_THREADS=1 OMP_NUM_THREADS=1 MKL_NUM_THREADS=1
A=research/acoustic
D=../daero-voice-data
M="$D/zip-stream"
mkdir -p "$D"
python -m pip install -r "$A/requirements.txt" huggingface_hub
hf download k2-fsa/sherpa-onnx-streaming-zipformer-korean-2024-06-16 \
  --revision 84fd200583460a3adb7f68b8dd6a740359a775ff \
  --include '*.int8.onnx' tokens.txt --local-dir "$M"
python "$A/serve.py" "$M"
```

Open `http://127.0.0.1:8787/` in Chromium on **the same machine**. Click **마이크 시작**, grant permission, say “팀별로 점수를 기록하고 합계를 보여 줘.”, then click **입력 종료** or wait for the 14 s cap. Use **기존 직접** for direct prediction and **텍스트 경유** for transcription with the research planner. The model is warm after server startup. Stop the server with Ctrl+C. The local server exposes a small renderer allowlist and the optional example, accepts one same-origin WebSocket, and persists no microphone audio, transcript or entries. Reloading loses edits.

Choose one server profile before starting it. The [fourth study](incremental/scope/README.md#english) uses `python "$A/serve.py" "$M" --scope`. For the earlier two-head profile use `--agreement`. Open [the staged mode](http://127.0.0.1:8787/?mode=staged). To use [optional automatic stop](endpoint/README.md) check the quiet interval before opening the microphone, or append `&end=auto` to that URL. The server is still local and one turn remains capped at 14 seconds.

To compare the last two direct models with the transcription baseline from a single utterance, start the server with `python "$A/serve.py" "$M" --checkup` and visit [the optional personal check](http://127.0.0.1:8787/check). [Scoring and privacy](selfcheck/README.md).

## Regrade the published outputs

The compressed file contains synthetic traces and generated program sources. No Python, audio files or model downloads are needed for this step. Use an empty directory to keep the original report intact.

```sh
A=research/acoustic
R=$(mktemp -d)
cp "$A/results/runs.jsonl.gz" "$R/"
node "$A/grade.test.mjs"
node "$A/score.mjs" "$R"
diff "$A/results/summary.json" "$R/summary.json"
diff "$A/results/cases.jsonl" "$R/cases.jsonl"
node "$A/cases.mjs" "$R" | diff "$A/CASES.ko.md" -
```

## Synthetic example and live browser test

Continue in the Python environment above. Install FFmpeg on PATH. [Supertonic 2](https://huggingface.co/Supertone/supertonic-2/tree/75e6727618a02f323c720cba9478152d4bc16ca4) has separate OpenRAIL terms. [Korean streaming Zipformer](https://huggingface.co/k2-fsa/sherpa-onnx-streaming-zipformer-korean-2024-06-16/tree/84fd200583460a3adb7f68b8dd6a740359a775ff) is a separate download. Neither upstream model nor the generated audio is in this directory.

```sh
python -m pip install supertonic==1.3.1 sherpa-onnx==2.0.4
hf download Supertone/supertonic-2 \
  --revision 75e6727618a02f323c720cba9478152d4bc16ca4 \
  --local-dir "$D/supertonic-2"
python "$A/synthesize.py" "$D/supertonic-2" "$D/wav" "$A/demo.jsonl"
python "$A/check_zipstream.py" "$M"
python "$A/check_stream.py" "$M" --example "$D/wav/example.wav"
python "$A/check_server.py" "$M" --example "$D/wav/example.wav"
python "$A/serve.py" "$M" --example "$D/wav/example.wav"
```

In another terminal, from the same checkout, use the repo's Playwright dependency and a Chromium executable. This uses a fake audio device and real browser capture, WebSocket, ONNX inference, Node planner and renderer. Do not point it at private recordings. The example is served only when supplied on the command line.

```sh
npm ci
CHROMIUM_PATH=/usr/bin/chromium node research/acoustic/browser.mjs \
  http://127.0.0.1:8787 ../daero-voice-data/wav/example.wav
```

## Replay with the published head

Stop the server before benchmarking. Reuse `A`, `D` and `M` in the activated environment. The synthesis script skips existing filenames. Use a new folder if prompts, voices or model revisions change. Each audio seed and voice is in the manifests. The FFmpeg resampler and CPU kernels can affect PCM hashes and decoding across builds.

```sh
python "$A/synthesize.py" "$D/supertonic-2" "$D/wav" \
  "$A/demo.jsonl" "$A/goals.jsonl" "$A/blind.jsonl" --jobs 2
python "$A/bench.py" "$M" "$D/wav" "$D/replay"
node "$A/score.mjs" "$D/replay"
```

The harness requires a fresh output file, fetches no data, tests 84 clips from PCM without using cached features, and writes the ungraded stream first. Each event records cumulative input milliseconds, simulated ready time, final flag and output. Only the offline scorer reads target values to mark predictions. `cases.jsonl` contains one row per utterance and route. Time is in milliseconds. Distribution pairs are p50 and p95 in that order. `lead` is positive when the last uninterrupted run of correct programs began before the final audible sample. `other` identifies an incompatible UI. The paired exact test is two-sided on discordant blind outcomes, exploratory, with no correction for multiple comparisons. Synthetic styles and prompts need not be independent.

## Refit the small head

Training is optional. Use the CPU wheel for PyTorch and leave the released checkpoint untouched. The cache contains encoder outputs for the training and development records. The training script selects on the 32 development clips only. Test the regenerated checkpoint in a separate worktree if necessary.

```sh
python -m pip install torch==2.8.0 --index-url https://download.pytorch.org/whl/cpu
python "$A/corpus.py" | diff "$A/goals.jsonl" -
python "$A/extra.py" | diff "$A/extra.jsonl" -
python "$A/synthesize.py" "$D/supertonic-2" "$D/wav" \
  "$A/goals.jsonl" "$A/extra.jsonl" --jobs 2
python "$A/features.py" "$M" "$D/wav" "$D/features" "$A/goals.jsonl" "$A/extra.jsonl"
python "$A/train.py" "$D/features" "$D/refit"
```

Compare `training.json` in the two model folders for PCM digests, seed, parameter count, selected epoch, history, NumPy agreement and weight digest. Use a fresh feature cache if the encoder or feature implementation changes. The published test cases are now visible. A future iteration needs independently written requests and new voices.
