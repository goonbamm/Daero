# When should a generated app appear?

The [48-goal benchmark](comparison/six/README.md#english) measures the first correct edit after a model receives a new Korean calculator request. Compare five formats under one model, inspect failures in an [offline viewer](../demo/Daero-calculator-benchmark.zip?raw=true) or [verify all 336 trials](comparison/six/REPRODUCE.md). A [three-input follow-up](comparison/transfer/README.md) tests a shorter representation. The separate [Flow scaling study](scale/README.md) compares data volume, wording and model size.

The [Records lab](../demo/Daero-records-lab.zip?raw=true) builds small apps from Korean text offline. [Flow graph selection](scale/projection/README.md#english), [sentence classification](scale/factors/README.md#english) and [learning where statistics are requested](scale/local/README.md#english) use separate, independently authored trials. See [all final outcomes](scale/local/TABLES.md) and the separate [time to first interaction](scale/local/INTERACTION.md).

Run `python3 research/verify_benchmarks.py` at the root of this research branch with Python 3.12 and Node 24 to verify the local archives. Use `--only comparison` for calculators, `--only records` for graph selection, classifiers, [training overlap](scale/novelty/README.md#english) and [editing](scale/editing/README.md#english), or `--only scale` for these records plus the [width study](scale/width/README.md#english), 228K CPU training logs and GPU evidence. No model downloads, training, accounts or GPU time are required.

The [first-exposure study](unseen/README.md) compares frozen demo builds on independently authored Korean goals, including behavior after editing, latency and failed attempts.

The [record book study](fields/RESULTS.md) tests whether a question can supply its own fields, filters and calculations without table metadata. The [arithmetic study](math/RESULTS.md) checks editable formulas and a [paired audio experiment](math/EAR-RESULTS.md) measures when they can first be used.

The [v0.7 spoken goal study](purpose/README.md) checks whether an intended outcome can imply the data model, behavior and useful defaults. It uses frozen Korean speech and typed tasks in six domains, a separate replication, and an [exploratory open set](purpose/OPEN.md). It preserves first attempts, program sources and interaction traces.

The [comparison question experiment](questions/README.md) tests whether a question alone identifies what to record, how to group observations and what to compute. It includes two rounds of unseen prompts and Korean synthesized speech.

The [goal inference study](goals/README.md) measures how often a high-level goal becomes a working program by the end of speech. [Recompute the scores](goals/README.md#reproduction) or [read the Korean summary](../docs/goals.md).

The [open-ended program study](generation/README.md) covers behavior synthesis, inference from examples, speech and the paired v0.2 browser baseline. The experiments below use the original catalog.

[한국어 요약](../docs/design.md) · [Run the playground](../README.md) · [Browser benchmark](../benchmark.js)

A good preview should become useful early, stay correct during revisions and preserve work. Test these separately. We separate **opportunity on an audio timeline**, **real-time browser speech processing** and **elapsed time after a text event**. The model study isolates text generation.

## Reproduce the results

Run from the repository root with Node.js 22+. The two voice replays need only the checked-in text and JavaScript. No microphone, model or service is required.

```sh
npm run replay
node research/replay.js --validation --detail
npm ci
npm run tokens
npm run report               # inspect archived CPU and browser runs
npm run check:research
```

The check compares deterministic reports computed by the current source against committed JSON and checks the consistency of recorded measurements. It does not rerun inference or regenerate wall-clock data. To make an intentional change, inspect results before passing `--write` to the relevant script. Keep any performance claim attached to a commit and a set of fixtures.

## Experiment 1 · revisable speech

A user says “이십오 분 집중하고 오 분 쉬는 타이머 만들어 줘.” In [one real decoder trace](voice/traces.jsonl) (`ko-double-F1`), the interim text reaches `[25] 분 집중` at 1.84 s. The planner recognizes 25 minutes and defaults to a five-minute rest. The final result arrives at 4.96 s. This particular guess saves 3.12 s on the recording timeline. A different break duration could make the same guess wrong. The screenshot in the README is a replay of this trace, including the decoder's errors. Recreate it with `npm run capture`, Chromium, Korean fonts and FFmpeg.

### Design

We wrote paired Korean and English utterances, initial apps and exact intended targets. A null target means the planner should decline, including negation and unrelated speech. We generated synthetic speech, ran streaming recognition and replayed the **same sequence of complete replacement hypotheses** under four policies. They share the same final planner.

- `final` waits for the endpoint.
- `eager` immediately shows each parseable hypothesis. Unrecognized text restores the base.
- `confirmed` asks for equal app definitions from two consecutive distinct hypotheses. Repeated delivery of the same text adds no evidence.
- `guarded` uses intent and argument checks. For example, a duration alone is weak evidence for a timer. A provisional removal waits. See [ready](../public/plan.js) and the [session implementation](../public/session.js).

The [development set](voice/prompts.jsonl) has 16 paired scripts, 32 utterances, three voices per utterance and 96 [traces](voice/traces.jsonl). We used these traces to adjust the rules. The [second set](voice/validation-prompts.jsonl) has 13 new paired scripts, 26 utterances and two other voices per utterance, producing 52 [traces](voice/validation-traces.jsonl). We fixed one trailing comma case after seeing the second set's clean-text score of 25/26. It changed no speech outcomes. Subsequent fixes are documented in the history. Treat both sets as inspectable regression fixtures. Speakers, phrases and intent families are correlated.

### Results on the second set

| Policy | Correct before speech end / 40 requests | Correct before final / 31 successes | Median lead vs final | Median relative to speech end | Any wrong preview / 52 | Sum of wrong intervals |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| Final | 0 | 0 | 0 ms | +1,025 ms | 0 | 0 ms |
| Eager | 22 | 31 | 1,440 ms | −323 ms | 11 | 11,760 ms |
| Confirmed | 12 | 22 | 720 ms | +324 ms | 8 | 6,480 ms |
| Guarded | 22 | 31 | 1,243 ms | −253 ms | 6 | 6,000 ms |

All policies produced the exact final app on 31/40 requests and declined all 12 distractors. The remaining nine requests were declined and count as misses. Guarded reduced cumulative wrong exposure by 49.0% compared to eager here. Waiting for two matching parses lost more early successes. [Full results by language and voice](results/validation-replay.json).

| Guarded | Final exact on requests | Before speech end | Median lead on successes | Wrong previews |
| --- | ---: | ---: | ---: | ---: |
| Korean | 16/20 | 14/20 | 1,440 ms | 4/26 |
| English | 15/20 | 8/20 | 960 ms | 2/26 |

On the [development set](results/replay.json), 61/78 requests were exact, 13 produced a wrong app, four were declined and one of 18 distractors was accepted. Guarded gave 49 early successes and 9,813 ms of wrong exposure across six traces. Eager gave 51 early successes and 33,621 ms of wrong exposure across 22 traces. The final transcript of `en-negative-negation-M1` was “do create a timer” for the spoken “Do not create a timer.” A recognition hypothesis cannot authorize an irreversible action.

### What changed after inspecting mistakes?

In [the initial run](https://github.com/goonbamm/Daero/blob/076395e89ab3748b50ea19e5b679ea5df6fa56ff/research/results/validation-replay.json) the parser got 32/40 requests right, returned two wrong apps and declined six. It summed “two five people” to seven in `en-amend-M2` and supplied a default party size when Vosk recognized “among for friends” in `en-fare-F2` and `en-fare-M2`. One of these guessed values happened to match. We tightened cardinal grammar and declined unfinished party sizes. Both wrong results and one lucky match became abstentions. Guarded wrong exposure went from 6,960 to 6,000 ms. The updated scores describe behavior on known cases. A separate test with new speech is needed for generalization.

### Scoring

The [scorer](metrics.js) evaluates each event at its recorded audio timestamp. Only the scorer sees the target, end time or future events.

1. Require the final **ordered** app to equal the target including values. A correct refusal must end in `unrecognized`. Equality on clean text is a separate sanity check. These prompts were selected from the supported domain.
2. Find the first target control that is new or changed relative to the base. Count it only once its full spec remains present through the final event, with no wrong controls. A removal needs the entire intended result. This is a proxy for usability. It does not test a person's ability to act.
3. Measure `final time − stable time` and `stable time − speech end` for final exact app requests only. Medians are computed per column. A negative relative time is early. The before-speech-end rate includes **all** app requests in the denominator.
4. Between successive events, charge a wrong preview when a changed screen shows a spec outside the target, drops something it should retain, or appears on a distractor. A correct subset is allowed. The untouched base is neutral. Sum the duration of these intervals across all traces. There is no assumed dwell time after final errors. A revision counts a transition dropping at least one previously visible spec from a non-base screen.

Timing is quantized by recognizer updates. Endpoint settings and the silence tail influence the reported lead. A fast recognizer with aggressive endpointing can leave less room for this approach. These small samples contain no people speaking into a live microphone, noisy rooms or network delays. They do not establish population accuracy or speed.

### Regenerate the synthetic traces

Optional. The reference run used Python 3.12, the [pinned requirements](voice/requirements.txt), FFmpeg and CPU inference on Linux. Follow the licenses and usage restrictions for each model. The repository contains prompts and synthetic ASR text. Three short synthetic [Supertonic 2](https://huggingface.co/Supertone/supertonic-2) examples and their recorded hypotheses are bundled in the v0.7 [listening demo](../scripts/utterances.js). They are generated speech, not human participants. The repository contains no speech or GGUF model weights. To reproduce the full speech studies, generate the evaluation WAVs locally.

1. Place [Supertonic 2](https://huggingface.co/Supertone/supertonic-2/tree/75e6727618a02f323c720cba9478152d4bc16ca4) in `models/supertonic-2`, or pass `--download-tts` to the script. For the exact snapshot use the linked revision. The publisher's model license applies separately.
2. Download and extract [Vosk English 0.15](https://alphacephei.com/vosk/models/vosk-model-small-en-us-0.15.zip) and [Vosk Korean 0.22](https://alphacephei.com/vosk/models/vosk-model-small-ko-0.22.zip) as `models/vosk-model-small-en-us-0.15` and `models/vosk-model-small-ko-0.22`. See [model licenses](https://alphacephei.com/vosk/models).
3. Keep models in a scratch directory outside the checkout. From the repository root run the following, changing the model path if needed.

```sh
python3 -m venv .venv
. .venv/bin/activate
python -m pip install -r research/voice/requirements.txt
python research/voice/run.py --models ../models > /tmp/genlet-dev.jsonl
python research/voice/run.py --models ../models --validation > /tmp/genlet-validation.jsonl
```

[Generation code](voice/run.py) uses F1/M1/F3 or F2/M2, six synthesis steps, speed 1.05 and a per-utterance NumPy seed. FFmpeg converts mono speech to signed 16-bit PCM at 16 kHz. We trim trailing samples below absolute amplitude 164, take the last retained sample as reference speech end and add 1,280 ms silence. We pass blocks of 80 ms to Vosk, record changed partials and stop at its first endpoint. At file end we force a final result if needed (22/96 development, 10/52 second set). An early decoder cutoff stays a cutoff. Runtimes and hardware can change regenerated traces. For exact policy comparisons replay the checked-in traces.

## Experiment 2 · how much text must a model write?

[Encoding script](encoding.js) round-trips 24 distinct nonempty target apps from both prompt sets and the Markdown catalog. It deduplicates equivalent compact strings. It counts minified objects and positional arrays with the same values, one per line including the final newline. Both encodings use JSON. A decoder can dispatch the first complete line immediately.

| Tokenizer | All object records | All tuples | First object records only | First tuples only | System text, object / tuple |
| --- | ---: | ---: | ---: | ---: | ---: |
| o200k_base | 482 | 302 | 381 | 242 | 401 / 358 |
| cl100k_base | 510 | 325 | 407 | 263 | 405 / 363 |

On o200k_base the reference outputs used 37.3% fewer tokens. The counts use the default record values. Parameterized names that share a default app are counted once. System counts are for one prompt, without chat framing. The output columns sum reference strings across apps. [Raw counts](results/encoding.json). Different tokenizers, model errors, retries, prefill and decoding rate all influence elapsed time.

## Experiment 3 · the cost of reading the instructions

We tested the same 26 clean app requests in both output formats, with and without a precomputed system prompt. This is **104 scored local generations** on Qwen3 0.6B Q8_0 with four CPU threads. The two warm contexts reused 431 and 389 system tokens, respectively. All times are medians. [Protocol, pinned model and commands](model/README.md) · [Uncached scores](results/model.jsonl) · [Cached scores](results/model-cached.jsonl)

| Qwen condition | First text | Completion | Valid / 26 | Exact / 26 | First record on four shared successes |
| --- | ---: | ---: | ---: | ---: | ---: |
| Objects, reset each prompt | 11.79 s | 17.98 s | 14 | 5 | 15.92 s |
| Tuples, reset each prompt | 10.94 s | 27.55 s | 7 | 4 | 13.74 s |
| Objects, cached prefix | 1.64 s | 7.92 s | 14 | 5 | 6.13 s |
| Tuples, cached prefix | 1.61 s | 24.55 s | 7 | 4 | 4.59 s |

The first two timing columns include failed generations. Only four prompts were correct in every condition. They are the Korean and English timer-with-break and water-counter prompts. Both happen to request the sample numeric values in the model instructions. On this narrow intersection the compact record arrived earlier. Across all 26 prompts the tuple format produced fewer valid outputs and took longer to finish. One tuple output in each pass reached the generation limit. Exact equality is strict about order and labels, but even basic schema adherence was weak.

This is a practical reason to serve common requests locally and make model planning opt-in. Precomputing the system prefix affected first output much more than removing field names in this setup. It does not solve semantic extraction. Different models and constrained decoding could change the result. Some trials shared the CPU with browser and audio tests. These measurements are exploratory and exclude model loading, initial cache creation, network transport and browser work.

## Experiment 4 · from audio to browser controls

We played the five illustrative synthetic WAVs through the on-device [voice adapter](../examples/voice/README.md) with a Web Audio stream substituted for the microphone. A Playwright action landed before recognition finished in 5/5 trials and before the audio ended in 2/5. All five actions survived the final update. Median click lead relative to the final callback was 1,325 ms. These deliberately chosen examples illustrate interaction. A separate run under heavy CPU load missed one full composition and delivered no clicks before speech end. [Methods and raw click results](voice/README.md).

We then repeated the complete **52-case second set** through the actual Chromium audio pipeline without concurrent model generation. In this pass the test checked the enabled controls and read layout after every transcript event. The timing includes audio playback, loopback transport, Vosk processing and DOM work. It excludes human reaction, permission dialogs, physical audio capture, network model calls and the time before playback. [Raw observations](results/validation-live.json).

| Guarded timing | Requests solved | Correct before speech end | Correct before recognition ended | Wrong final / declined requests | Median lead on successes |
| --- | ---: | ---: | ---: | ---: | ---: |
| Audio timeline, all | 31/40 | 22/40 | 31/31 | 0 / 9 | 1,243 ms |
| Browser, all | 29/40 | 8/40 | 29/29 | 2 / 9 | 837 ms |
| Browser, Korean | 14/20 | 2/20 | 14/14 | 2 / 4 | 630 ms |
| Browser, English | 15/20 | 6/20 | 15/15 | 0 / 5 | 914 ms |

The difference between timing modes includes changes in **what was recognized**. 12 of 52 final transcripts differed. Web Audio framing and scheduling can change Vosk's results. 22 browser trials used the defined manual stop at 1,280 ms after audio ended. This stopping rule affects the measured lead. All 12 distractors were declined. The six traces with wrong previews totaled 5,634 ms. The median setup was 255.5 ms before signal playback, with both the application and Vosk model already loaded.

The Korean request for 40 minutes of work and ten minutes of rest illustrates two failure modes. In one browser trial, the decoder omitted a break duration and the default was wrong. In another, the recognizer transcribed 40 as four. Values need to be visible and easy to correct. Decisions about exposing a preliminary tool should account for the cost of being wrong.

## Browser timing

With Playwright Chromium installed, use `npm run bench` or set `CHROMIUM_PATH`. [The benchmark](../benchmark.js) runs two conditions. For each, it warms up on 14 events and cycles through seven requests 20 more times. It checks for an enabled control with nonzero layout width after a text input. It separately records the second animation frame as a proxy for visible output. Percentiles use nearest rank.

| Condition | Enabled + layout p50 / p95 | Second frame p50 / p95 |
| --- | ---: | ---: |
| Playground input event, reusable widgets | 5.0 / 8.2 ms | 33.3 / 36.3 ms |
| SDK mount and commit with a new renderer | 4.1 / 6.9 ms | 33.0 / 35.5 ms |

[All 280 samples](results/browser.json) are from one headless Chromium 156 run on Linux x64 with Node 24.22.3 and four available CPU threads. The two paths do different work. The playground also updates examples and follow-up actions. Both have loaded the modules and assets. No initial download, speech recognition, model response or human reaction time is measured. Write a new local report with `npm run bench -- --write`.

## Related work

- [Skydive](https://openai.com/index/meet-skydive/) motivated overlapping interaction with an unfinished instruction.
- [A2UI](https://a2ui.org/specification/v0.9-a2ui/), [json-render SpecStream](https://json-render.dev/docs/streaming) and [OpenUI Lang](https://www.openui.com/docs/openui-lang) explore catalogs, streamed patches and compact UI descriptions. Genlet uses a small separate vocabulary. The token experiment compares its own two encodings.
- [Web Speech interim results](https://developer.mozilla.org/en-US/docs/Web/API/SpeechRecognitionEvent/results) may be revised or removed, which motivates using full hypotheses and turn identity.
- [Shangguan et al.](https://arxiv.org/abs/2006.01416) study stability of partial recognition. [Whetten et al.](https://arxiv.org/abs/2302.12049) measure incremental timeliness and revocations. [Schwarz et al.](https://arxiv.org/abs/2305.13794) study gains and failed predictions from acting before endpointing. Our measurements operate at the app specification level. We did not replicate their speech benchmarks.
