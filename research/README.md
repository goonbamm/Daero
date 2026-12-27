# When should a generated app appear?

[한국어 요약](../docs/design.md) · [Run the playground](../README.md) · [Browser benchmark](../benchmark.js)

A good preview should become useful early, stay correct during revisions and preserve work. Test these separately. The speech experiment measures **opportunity on an audio timeline**. The browser benchmark measures **elapsed time after a text event**. Neither includes the other.

## Reproduce the results

Run from the repository root with Node.js 22+. The two voice replays need only the checked-in text and JavaScript. No microphone, model or service is required.

```sh
npm run replay
node research/replay.js --validation --detail
npm ci
npm run tokens
npm run check:research
```

The check compares reports computed by the current source against committed JSON. To make an intentional change, inspect results before passing `--write` to the relevant script. Keep any performance claim attached to a commit and a set of fixtures.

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

In [the initial run](https://github.com/goonbamm/realtime-genapp/blob/076395e89ab3748b50ea19e5b679ea5df6fa56ff/research/results/validation-replay.json) the parser got 32/40 requests right, returned two wrong apps and declined six. It summed “two five people” to seven in `en-amend-M2` and supplied a default party size when Vosk recognized “among for friends” in `en-fare-F2` and `en-fare-M2`. One of these guessed values happened to match. We tightened cardinal grammar and declined unfinished party sizes. Both wrong results and one lucky match became abstentions. Guarded wrong exposure went from 6,960 to 6,000 ms. The updated scores describe behavior on known cases. A separate test with new speech is needed for generalization.

### Scoring

The [scorer](metrics.js) evaluates each event at its recorded audio timestamp. Only the scorer sees the target, end time or future events.

1. Require the final **ordered** app to equal the target including values. A correct refusal must end in `unrecognized`. Equality on clean text is a separate sanity check. These prompts were selected from the supported domain.
2. Find the first target control that is new or changed relative to the base. Count it only once its full spec remains present through the final event, with no wrong controls. A removal needs the entire intended result. This is a proxy for usability. It does not test a person's ability to act.
3. Measure `final time − stable time` and `stable time − speech end` for final exact app requests only. Medians are computed per column. A negative relative time is early. The before-speech-end rate includes **all** app requests in the denominator.
4. Between successive events, charge a wrong preview when a changed screen shows a spec outside the target, drops something it should retain, or appears on a distractor. A correct subset is allowed. The untouched base is neutral. Sum the duration of these intervals across all traces. There is no assumed dwell time after final errors. A revision counts a transition dropping at least one previously visible spec from a non-base screen.

Timing is quantized by recognizer updates. Endpoint settings and the silence tail influence the reported lead. A fast recognizer with aggressive endpointing can leave less room for this approach. These small samples contain no people speaking into a live microphone, noisy rooms or network delays. They do not establish population accuracy or speed.

### Regenerate the synthetic traces

Optional. The reference run used Python 3.12, the [pinned requirements](voice/requirements.txt), FFmpeg and CPU inference on Linux. Follow the licenses and usage restrictions for each model. The repository contains project-authored prompts and synthetic ASR text. It redistributes no weights or audio.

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

On o200k_base the reference outputs used 37.3% fewer tokens. System counts are for one prompt, without chat framing. The output columns sum reference strings across apps. [Raw counts](results/encoding.json). Different tokenizers, model errors, retries, prefill and decoding rate all influence elapsed time.

## Browser timing

With Playwright Chromium installed, use `npm run bench` or set `CHROMIUM_PATH`. [The benchmark](../benchmark.js) warms up on 14 events and cycles through seven requests 20 more times. It checks for an enabled control with a nonzero layout width after an input event. It separately records time until the second animation frame. A frame callback approximates when the change may be visible. The renderer cache is warm. No download, speech recognition or model is timed here.

## Related work

- [Skydive](https://openai.com/index/meet-skydive/) motivated overlapping interaction with an unfinished instruction.
- [A2UI](https://a2ui.org/specification/v0.9-a2ui/), [json-render SpecStream](https://json-render.dev/docs/streaming) and [OpenUI Lang](https://www.openui.com/docs/openui-lang) explore catalogs, streamed patches and compact UI descriptions. Genlet uses a small separate vocabulary. The token experiment compares its own two encodings.
- [Web Speech interim results](https://developer.mozilla.org/en-US/docs/Web/API/SpeechRecognitionEvent/results) may be revised or removed, which motivates using full hypotheses and turn identity.
- [Shangguan et al.](https://arxiv.org/abs/2006.01416) study stability of partial recognition. [Whetten et al.](https://arxiv.org/abs/2302.12049) measure incremental timeliness and revocations. [Schwarz et al.](https://arxiv.org/abs/2305.13794) study gains and failed predictions from acting before endpointing. Our measurements operate at the app specification level. We did not replicate their speech benchmarks.
