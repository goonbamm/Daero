# Spoken goals · Daero

[실험 계획](PROTOCOL.md) · [본평가와 별도 검증](RESULTS.md) · [자유 요청의 한계](OPEN.md) · [공책 실험](NOTEBOOK.md) · [검색 및 음성 실험](RESEARCH.md) · [실행 명세](../../docs/outline.md) · [모델의 직접 생성](DECODER.md) · [5개 형식 비교](../comparison/FIVE.md)

[Third wording set](TRANSFER.md) · [Final wording check](VALIDATION.md) · [Questions without a task list](SITUATIONS.md) · [Composed operations](CROSSED.md) · [Compact decoder](IMPLICIT.md) · [Paired model experiments](WORKER.md) · [Alternate phrasings](WORDING.md) · [Early generation](AHEAD.md)

## What was timed

The [24 rate and ratio questions](RATIOS.md) use a separate fixed pair of revisions, both inputs, and strict unit and column matching. [Replay the recognition variants](RATE-PATHS.md) with `node research/purpose/rate-paths.js --check` in a Git checkout. The routine report can audit the recorded programs without Git.

The [questions from settings](SITUATIONS-RESULTS.md) included only one question we could answer from local observations. After seeing all four speech tests, we also [ran the same audio again](RETEST.md) on a single revision. By two seconds 41 cases changed from miss to pass and four changed from pass to miss. The [paired table](RESULTS.md) compares against the first candidate for each set. Changes include differences between transcriptions. Keep these results separate from the prospective tests.

Each WAV was played in real time on a new page, through the same microphone adapter as the local demo. A scripted operator watched the generated surface, used its displayed identifiers and input types to enter values and pressed enabled buttons. A result had to survive final recognition. The first preserved action sequence sets the time. A negative time means the browser had already completed those actions while the recording was still playing. It does not mean a person could perform the actions this quickly.

The measured process has no access to reference fields, the intended operation, WAV end time or answer. The test controller does. Both the baseline and the treatment receive identical audio in the same order. A second, separate run supplies the written utterances to distinguish planner errors from transcription and timing effects. There is no external LLM in this path. The three optional acoustic models and the word scorer run locally. The local LLM used to **write** the evaluation text is never invoked to solve this evaluation.

The [results](RESULTS.md) separate missed two-second deadlines into eventual successes, failures that still worked when typed and failures on both inputs. A text-only success suggests investigating speech recognition, plan selection and preservation of edits. Both inputs failing suggests checking the goal and the generated behavior before spending time on latency. Each row is one paired observation. It cannot isolate the cause on its own.

## Audit without speech models

From the root of a source checkout, use Node.js 22 or newer, Python 3.11 or newer and the locked dependencies.

```sh
npm ci
python3 research/purpose/verify_seal.py --check
python3 research/purpose/paper.py --check
python3 research/purpose/situations.py
node research/purpose/situations.js --check
node research/purpose/report.js --check
node research/purpose/size.js --check
node research/purpose/boundaries.js
node research/purpose/cross-report.js
node research/purpose/attributes.js
node research/purpose/combinations.js
node research/purpose/names.js
node research/purpose/diagnose.js
node research/purpose/paraphrases.js
```

- [Draw](draw.py), [writer](write_cases.py) and [verification](verify_seal.py) preserve every brief, first-pass completion, retry, selection and speaker assignment. The 40 distinct task strata are developer-specified. Only the assignments and wordings were hidden. A transcription, writing or planning failure stays in the denominator.
- [Action checks](exercise.js) call [measurement](measures.js) and [record](changes.js) probes through the [DOM adapter](dom.js). The [audit](audit.js) checks receipts, timestamps and retained results and pairs audio hashes. The [report](report.js) runs successful terminal programs again. It preserves both the mechanical score and exclusions from semantic review. The default audit checks data integrity without suppressing failed experiments.
- [Initial values and roles](evidence.js) apply additional negative checks to both arms, both input channels and each exposed retest. The evaluator has annotations for 24 particular prompts, written after seeing the original four sets. It inspects the start of the successful interaction before the driver changes a field and separately opens the final export. A correct formula with a wrong budget, wrong event role or missing unit loses credit. A failed initial state gets no later time estimate. The original [manual exclusions](../results/purpose/studies.json) are preserved. [Tests](../../tests/purpose-evidence.test.js) verify that the same observations fail as in the five earlier comparisons. The annotations are outside the planner and training graph. This audit is intentionally incomplete. It cannot determine the correct intent of an arbitrary utterance.
- [Structure comparison](structure.js) discards most literals and names. Even a syntactically new structure can implement a familiar behavior. [Combinations](combinations.js) and [unknown labels](names.js) are constructed probes the implementer could inspect. They test factor changes at fixed wording. Do not combine those numbers with the blind test.
- [Size comparison](size.js) checks that compiling the outline reproduces the whole program. It counts just the body including one newline on each side. It omits the common title. It has no prompt cost or LLM latency component.
- [Dependency and text check](boundaries.js) inspects the browser import graph, training sources, scripts and recipes. It cannot rule out a hand-coded family of behaviors. Read [the planner](../../public/purpose.js), [open vocabulary extraction](../../public/columns.js) and [compiler](../../public/outline.js) to inspect their inductive biases.
- [Package compatibility](compatibility.js) also requires the baseline Git object in a complete checkout. Run `node research/purpose/compatibility.js`. If all you have is a source ZIP, use the accompanying Git bundle for this particular check.

## Inspect the browser

The [model viewer](../../demo/Daero-models.zip?raw=true) covers paired local generation runs. Switch the time budget, experiment and question. The summary counts successful terminal programs returned by that deadline. A quick error can reduce the overall median. **직접 사용** runs the saved program with its original defaults. **검사 재현** replays the commands of a successful probe. It starts on the final step and has its own state. **모델 출력** includes the original emissions, first output, first usable control and terminal time. All generated strings are treated as data.

The [builder](models.js) verifies emission hashes, runs the behavioral probes again and records their inputs. The [browser test](../../tests/models-browser.js) compares the displayed fields, result values and table cells for every step against a separate interpreter run, tests failed and missing programs, checks keyboard-accessible dialogs and edits, and runs axe checks on representative states. No local model is needed to reproduce this part.

Install Chromium with `npx playwright install chromium` or set `CHROMIUM_PATH` to a local binary. Run `npm run demo`, then open `dist/Daero-purpose.html` or decompress [the saved viewer](../../demo/Daero-purpose.zip?raw=true). The viewer contains no audio and makes no network requests. It can render a fresh instance of the final program and replay the timing of recorded transcript changes. It also shows the actual edits and final readings for passing cases. App inputs you enter in the viewer cannot influence the score.

Try the **글만 성공** filter. Pick a request, switch between **음성** (speech) and **글** (text) and compare the two actual programs. Open **인식과 채점** for the recording timeline, interaction trace and any review notes. **실행 명세** shows the source. Switching versions or input methods starts each displayed app with its original defaults. The score cards and times in the request list always refer to speech.

```sh
node tests/purpose-browser.js
node tests/models-browser.js
node tests/cross-browser.js
node tests/outline-browser.js
node tests/open-browser.js
node tests/listen-browser.js
```

The **main demo** in `dist/index.html` also contains three [public examples](demo.jsonl). Click **예시 듣기** to play the actual Supertonic 2 recordings and stream the recorded Zipformer hypotheses into a fresh browser session. No microphone, remote service or model is active during replay. The selected app is planned locally again. Rewinding starts a new session. The [builder](../../scripts/utterances.js) copies only audio, wording, labels, duration and recognition events. It verifies the SHA-256 and duration against the [original observations](../results/purpose/demo.json). No expected operation or saved program goes into the recording. Run `node scripts/utterances.js --check` to verify this artifact. These three examples were chosen to illustrate the project and are outside the study.

## Re-run on local audio

Use the [synthesis instructions](../README.md) to set up Supertonic 2 and [the optional speech stack](../../examples/voice/README.md) for the two Korean Zipformers, word scoring and Whisper small. The model weights are not in the repository. Lay out `$MODELS/supertonic-2`, `$MODELS/zip-stream`, `$MODELS/zip-batch` and `$MODELS/faster-whisper-small`. Install the browser as above.

```sh
export MODELS=/absolute/path/to/models
export PYTHON=/absolute/path/to/speech-environment/bin/python
export TTS_PYTHON=/absolute/path/to/synthesis-environment/bin/python
export TTS_PYTHONPATH=
CANDIDATE=149ebe6dc4c781cc0ab6a832e041d105b36dbf8a bash research/purpose/reproduce.sh
```

This requires the baseline and candidate Git objects. It synthesizes once per corpus and runs one paired comparison in a fresh temporary directory. The two builds are extracted from Git archives with a shared driver. [trial.sh](trial.sh) refuses to overwrite results. Reruns are new measurements. The new report is mechanical and does not import post-run manual exclusions. The [additional negative check](inspection.js) flags attempts to use a generic memo as a day or time input. The raw automatic outcomes in the logs and the original scorer are unchanged. Different devices, software builds or initial audio alignment can change both timing and text. Inspect all output, including early failures. To reproduce the preregistration history, see the specific revisions in [PROTOCOL.md](PROTOCOL.md) and the adjacent `.rev` files in [results](../results/purpose).

### Recorded environment

The primary run used a Linux x86-64 container (Intel Xeon Platinum 8573C host, four CPU equivalents and a 16 GiB memory limit), Node 24.22.3, Playwright 1.56.1, Chromium 156.0.8078.79 and Python 3.12.14. The speech environment used NumPy 2.5.5, ONNX Runtime 1.32.0, sherpa-onnx 2.0.4, faster-whisper 1.2.1, CTranslate2 4.9.5, kiwipiepy 0.26.0 and aiohttp 3.14.5. Each arm ran sequentially. The baseline was run first. This is one run per input and arm, without a randomized crossover or repeated device trials. Changes in host load, audio phase and scheduling can affect differences, especially near a deadline.
