# Inferring observations from a question

[한국어](../../docs/goals.md#무엇이-궁금한지만-말하기) · [Raw records](../results/questions) · [Offline replay](https://github.com/goonbamm/realtime-genapp/raw/refs/heads/main/demo/Genlet-goals.zip) · [Earlier goal experiments](../goals/README.md)

**Can the question someone wants to answer specify a whole interactive app?** “Which cafe has the shortest average wait time?” implies that each visit needs a name and a wait, the same cafe can appear several times, and the shortest mean wins. No interaction instructions were supplied. A useful app still needs to accept an observation, update the ranking and let a user correct a mistake.

Enter that question in Genlet or choose **대기 시간** for the Korean version. Log visits A 12, B 15, A 20. B wins with 15 versus A's 16. Delete the last row. A wins again. Undo restores B. The generated app starts with an empty history. No observations are fetched or fabricated.

## How it works

1. A [sequence model](../../public/slots.js) assigns five possible labels to cues, Korean syllables and English words. They mark the beginning and continuation of a grouping field, the beginning and continuation of a measure, and everything else. A constrained Viterbi pass recovers spans. The computation grows linearly with the number of tokens for this fixed tag set. Input offsets let us reuse names we have never seen.
2. [Deterministic code](../../public/questions.js) connects nearby operators to spans and checks for incompatible uses, ambiguity and unsupported conditions. It derives text, number and checkbox inputs, groups observations by a tuple of keys, calculates statistics, optionally ranks rows, displays ties and supplies deletion and undo. Minimum and maximum of the same field share a single input. A rate means the percentage of marked attempts. A count logs one occurrence per action. Some underspecified numeric questions offer a choice among sum, mean, min and max without losing records.
3. [Program execution](../../docs/program.md#from-a-question-to-a-table) uses the same bounded interpreter as all synthesized programs. The new operations are grouping, numeric ordering and a typed table. They can also be used by hand. Identifiers are validated. Labels and user-entered data remain text. A failed table shape check rolls back the update.
4. Partial speech can contain a noun that is still growing. For Korean, a guard can wait for the next particle or other evidence before showing the fields. On a temporary reversal, the renderer may recover an edited preview with the same program body within that turn. A [review heuristic](../../public/question-review.js) can prefer an alternative whole transcript for one changed field when an earlier secondary decode agrees on its fields, operations and rank. It never splices transcripts. No previous audio or data from other turns trains this decision.

The [trainer](../../scripts/slots.js) uses an averaged structured perceptron, following [Collins (2002)](https://aclanthology.org/W02-1001/). The [272 authored constructions](spans.txt) mark fields as `K` and measurements as `V`. Seed 4134 controls substitutions and shuffling. Korean spans vary in length, syllables and word breaks. English placeholders use one to three unknown words. Twelve substitutions each give 3,264 training rows, with repeats possible. Eight passes update the scores of predicted and gold paths. The resulting [weight file](../../public/slot-weights.js) has 6,010 retained feature rows and occupies 153,927 bytes. These weights locate spans. The operator cues, corrections, defaults, compiler and allowed operations are hand-written.

## Evaluation

A developer wrote these questions and their expected behaviors. The [pilot](pilot.jsonl) was visible throughout development. The [challenge](challenge.jsonl) came after the first 178-construction design. The [first implementation and results](https://github.com/goonbamm/realtime-genapp/commit/43c9b9bbfb7e3c3c77eaea3c1678575c13c626a8) precede extensions to the constructions, parsing, review and preview recovery. After inspecting failures we repeated the challenge. A third speech run used a stronger interim display guard. We froze the revised model and planner before writing [16 more](more.jsonl), eight in each language. These are small, related sets with one pass per condition. Neither users nor independent evaluators were recruited.

### Text

| Browser run | Pass | ≤100 ms | ≤250 ms | Passing median | Passing p95 |
| --- | ---: | ---: | ---: | ---: | ---: |
| Pilot, seen | 12/12 | 7 | 12 | 91.7 ms | 216.6 ms |
| Challenge, first attempt | 12/20 | 9 | 12 | 68.4 ms | 131.6 ms |
| Same challenge after tuning | 19/20 | 9 | 18 | 107.2 ms | 325.1 ms |
| Additional 16, first attempt | 11/16 | 10 | 11 | 61.3 ms | 101.9 ms |

The [browser driver](../goals/browser.js) creates a fresh document per request in running Chromium on loopback, starts from an unrelated tracker, then dispatches text input and submission. No server generation runs in these rows. The measured interval includes two animation frames and the [DOM exercise](probe.js). It excludes loading the page and models. Latency percentiles here include only passing requests. Threshold counts use the entire set. A quick failure is never a fast pass.

The probe looks for the expected text fields and numeric or binary observations. It normalizes spacing, underscores and case. It changes inputs across several rows, tests tuples differing in one field and independently evaluates the table after every addition, deletion and undo. Ranking checks require a winning group first and all leaders visible. The probe checks particular controls and labels, so an alternate usable implementation can fail. It does not check every possible user interaction. The application only receives the request. The judge runs separately in the same tab.

**Full program pilot.** A warm Qwen3-4B-Instruct-2507 Q4_K_M worker using two CPU threads, cached instructions and the previous generation grammar returned `UNSUPPORTED` on 10 of the 12 pilot questions. The other two programs had fixed numeric fields. Neither let a person record observations. None passed. The [raw worker log](../results/questions/pilot-model.jsonl) shows a median completion of 4.65 s and a p95 of 88.81 s, including abstentions. The old prompt and grammar did not teach the new table operation. This is a diagnostic of the prior pipeline. It cannot measure the benefit of the span model in isolation. The 41.34 s historical reference uses a [different set of requests](../goals/README.md#experimental-design).

### Synthesized Korean speech

| Live replay | Pass | By end | Within 500 ms | Median offset on successes | Lost work | Failed intermediate check |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| Challenge, first attempt | 4/10 | 4 | 4 | −425 ms | 1 | 8 |
| Same clips after revisions | 8/10 | 6 | 7 | −173 ms | 1 | 8 |
| Same clips with display guard | 8/10 | 7 | 7 | −231 ms | 1 | 4 |
| Additional questions, first attempt | 4/8 | 3 | 3 | −369 ms | 0 | 4 |

Supertonic 2 speakers F1 and M1 alternate. The real-time tests feed trimmed synthesized audio into a MediaStream, through the normal worklet, speech bridge, streaming Zipformer, early and final second-pass decodes and conditional Whisper Small recognition. The driver receives the reference. The recognizers only receive audio. As in the [speech protocol](../goals/README.md#reading-the-clock), the end is the earlier of trimmed duration and the playback callback. A passing observation must survive all later checked revisions. A negative offset means the interaction was verified before the end. The last two columns count clips with at least one event of each kind. Clips can have both. Short unobserved flashes can be missed.

The early guard coincided with fewer failed previews. Run-to-run recognition and scheduling vary. The measurements do not isolate a causal effect. On the last eight, final recognition arrived a median 1.84 s after the end, with one 11.45 s delay. Three apps were usable by the end. One more passed after 636 ms. Human voices, background noise and non-loopback network costs remain unmeasured.

### Where it breaks

- The revised challenge missed the implied category and spend in “Where is most of our monthly catering budget going?” Speech also confused 수온 with 수원 and 지연 시간 with 지원. A recovery on 층마다 took 1.78 s after speech ended.
- The new text misses were `ko-pollen`, `ko-commute`, `en-line`, `en-charger` and `en-sale`. The system misread butterflies per flower bed, failed to infer weekday and commute duration from two named days, missed a bus-line construction, truncated “charging speed” to “charging”, and missed that profit by location required subtracting material costs.
- Six of the eight new Korean texts worked. In speech, 공정별 became 공정멸 and 슛 became 슈. Review recovered the first cue in its alternative transcript but the app kept an already executable, incorrect proposal. The strict field check also penalizes the missing consonant in 슛. A usable calculation can still have a misleading caption.
- The local question path is bounded to 160 UTF-16 units, 100 tokens, 1–3 grouping fields, 1–3 statistics, 100 rows, and ranking by a single statistic. It cannot generally infer missing domain facts, new algorithms or a data source. Users must supply observations and choose consistent units. A default of 1 is labeled as an example and enters the history only if the user records it. Closing the page drops live entries.

### Can a person do useful work before the last word?

In Korean the adjective deciding the order often comes last. After “어느 구역의 평균 온도가” we already have the two fields and the operation. We can compute both extremes and accept observations, leaving order open. A later “가장 높을까” or “가장 낮을까” changes the projection. Data and undo history survive the change. If recognition stops at “가장” with enough evidence for both fields, the user sees both groups with an unresolved direction indicator. A full secondary hypothesis with the same fields and operations may supply a missing direction.

We ran a separate [12-clip experiment](order.jsonl). The first four are the cafe example from the demo, synthesized by F1, M1, F4 and M4. Observing its delay motivated this change. The other eight questions were written after implementing the early-entry design. They all ask about a single average, with both high and low targets. They deliberately exercise this feature. The two versions heard identical WAV files in separate runs with live recognition. Their transcripts can differ.

| Live version, 12 clips apiece | Three entries by end, preserved | Correct ranking by end | Correct ranking within 500 ms | Final rank pass | Median retained entry | Median passing rank |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| [Wait for direction](../results/questions/before-questions-order-zipformer-ko-review-early-refine.json) | 1 | 1 | 4 | 8 | +479 ms | +479 ms |
| [Allow early entry](../results/questions/questions-order-zipformer-ko-review-early-refine.json) | 8 | 0 | 5 | 7 | −314 ms | +443 ms |

The [probe](entry.js) records A 12, B 15 and A 20 as soon as the requested inputs exist. It checks for two groups, sample counts and means of 16 and 15. It watches for changed or dropped rows on each observed revision. The final deletion must flip the leader and undo must restore it. The **entry** clock counts an uninterrupted write with correct values even when the direction is unresolved. The **rank** clock separately requires the right leading name and value, first row and final deletion and undo. Showing both extremes cannot satisfy it. The test performs scripted actions after two frames. It does not estimate human typing time. Each median is conditional on meeting the corresponding test.

- On the same seven clips with a correct final rank in both runs, entry was a median **695 ms earlier**. For the cafe question 0/4 became 3/4 by the end of speech. On the eight additional questions 1/8 became 5/8. On those seven revised rank passes, the recognition event supplying the surviving direction arrived a median 423 ms after speech. From the event to checking the ranking took a median 27 ms. These medians need not sum to the overall median.
- In the second run one clip lost an early observation when recognition dropped the direction and the schema changed. Another confused 수확량 with 수박량, losing a previously correct rank. The final 실점 transcript stopped at 가장. We preserved its observations but scored the direction as a failure. Thus seven of the eight early entries also led to a correct final rank. Early work and correct completion are different outcomes.
- On the first run's **fixed transcripts**, the earlier planner offered the expected fields by speech end on one clip. The revised planner would offer them on nine. The [report](report.js) checks the individual programs at the recorded hypothesis timestamps. This last comparison omits rendering, interaction time and state migration. It measures the opportunity for early entry. It is separate from the browser results.

In the reader choose **기록 시작 시점**, **먼저 기록하기**, case **01** and **기록 시점**. Enter a cafe and a sample, press **기록**, then **최종 보기**. Your own row should still be present when the ranking appears. Moving backward resets edits.

## Can we hear the order sooner?

[Tail previews](../../examples/voice/tail.py) reuse a second copy of the Korean streaming transducer. It caches encoder state only for complete windows of real speech. Each proposal forks the state, covers the most recent partial window and seven overlapping frames, then pads with log silence. It discards both tentative states. No future samples, end time, reference words or synthesized silence enter the primary recognizer. It uses a second ONNX inference session for each graph. The extra computation can compete with recognition on a slower machine.

While a comparison is likely, this replaces the repeating offline prefix review. The primary recognizer and the full offline review still run. [Browser acceptance](../../public/app.js) requires an extension of the primary text and a guarded comparison already open with both extremes. [Exact write and reduction definitions](../../public/question-review.js) must match. Only the provisional direction changes. The primary stream can still correct a word or supersede the preview. No words are spliced. In an earlier pilot that could also open the form, spacing in a measurement name changed and lost a set of user entries. That pilot verified one of 12 ranks by speech end and two clips lost work. We narrowed the proposal to direction only.

| Speech run | Entries by end | Rank by end | Rank within 250 ms | Final rank | Lost work | Verified rank, passing median |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| Earlier 12, allow early entry | 8 | 0 | 0 | 7 | 1 | +443 ms |
| [Earlier 12, add tail preview](../results/questions/tail-questions-order-zipformer-ko-review-early-refine.json) | 9 | 6 | 8 | 8 | 1 | −61 ms |
| [New 12, allow early entry](../results/questions/questions-ending-zipformer-ko-review-early-refine.json) | 2 | 1 | 1 | 2 | 2 | +97 ms |
| [New 12, add tail preview](../results/questions/tail-questions-ending-zipformer-ko-review-early-refine.json) | 2 | 1 | 2 | 2 | 2 | −92 ms |

We saw the first 12 during development. Among the seven common passes the median change was 499 ms earlier. The difference in final passes also reflects changed recognition. The utterance that had been heard as 수박량 was now 수확량. Trial 12, which lost the final adjective, retained its records without a valid rank. The browser received a usable direction in nine trials, including a failure where a field was misheard. In this run the final text arrived a median 1.70 s after the speech ended. Early utility and completed speech recognition have different clocks.

The [new questions](ending.jsonl) and voices F3, M3, F5 and M5 came **after** that change. We ran the preview condition first this time, then the early-entry condition. Both used the same WAVs and warm loopback setup, with one trial per clip per condition. Voices and questions changed together. Only two passed in both conditions. The room trial went from +519 ms to +78 ms, the lodging trial finished later and still before speech end. Neither result is a reliable estimate of how often the technique helps. The unmodified text passed 9/12 on this planner. The slot model mistook part of an adjective for a measurement in three cases. The speech path also confused 책값 with 채값 and 수온 with 수원. A full alternate transcript can sometimes contain the right word although an executable first guess wins.

In the viewer select **끝소리 미리 읽기** and case **01**. Enter a value at **기록 시점** and jump to **말끝 보기** to see the preserved row and ranking. Compare **새 질문 · 기본** with **새 질문 · 미리 읽기**, including the missed cases.

## Choosing between complete transcripts

We then looked at the failures, corrected a Korean span boundary around superlatives such as “가장 긴지” and covered forms of 크다. The [planner](../../public/questions.js) identifies the end of the measurement before applying this exclusion. Entered as written, the second set of 12 went from nine passing rankings to twelve. The earlier set passes eleven with the current planner.

We also tried [Kiwi](https://github.com/bab2min/kiwipiepy) 0.26.0 as an optional tie breaker for two complete Korean hypotheses. Both kiwipiepy and its separately installed model carry their own licenses. We used the Apache-2.0 distributions. The [scorer](../../examples/voice/korean.py) normalizes the top analysis score by the length after trimming edge punctuation and removing spaces. A difference of at least 0.4 favors the second phrase. This development threshold has no calibrated probabilistic meaning. Both candidates must be short Hangul comparisons with restricted punctuation, no digits and no listed negation cues. A second hypothesis may still be selected by the pre-existing review logic independently of this score.

The [browser](../../public/question-review.js) requires a usable second result. For this score to change the selection it must retain grouping keys, operators and direction, with one changed measurement name and no selectable aggregation. An exception allows a clipped superlative if the other hypothesis ends in exactly that suffix. The signal is disabled for continuous dictation, follow-ups and edited previews, including hidden drafts. The chosen text is one complete recognition result.

| Same synthetic audio after tuning | Kept records by end | Rank by end | Within 250 ms | Final rank | Lost work | Verified rank, passing median |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| [Earlier 12](../results/questions/words-tail-questions-order-zipformer-ko-review-early-refine.json) | 7 | 4 | 7 | 7 | 2 | −12 ms |
| [Later 12](../results/questions/words-tail-questions-ending-zipformer-ko-review-early-refine.json) | 4 | 2 | 4 | 5 | 0 | +27 ms |

The two changes were measured together, once per clip with tail preview enabled, on the [recorded revision](https://github.com/goonbamm/realtime-genapp/commit/5886cb4ffa14424ca1f7a09a666a1b5744004d95). These results are retests. In the first set the score changed zero selections. 수확량 was recognized as 수박량 again and the total fell from eight to seven. In the second set we gained the player and bakery rankings as well as the shelter result. The latter switched 재료 기간 to 체류 기간 after full recognition, passing **1,914 ms after speech**. The other score-driven switch, 채값 to 색깔, still failed. Neither candidate said 책값. A higher language score alone is weak evidence for the intended measurement.

**Post-run change.** We now require the last syllable of the two metric names to match. The [report](report.js) re-evaluates those two switches on their fixed transcripts. Only the shelter switch remains eligible and the terminal rank judgments are unchanged. This replay does not establish new timings. The reader preserves both historical decisions under **기록 시작 시점 → 새 질문 · 개선 후**, trials **02** and **11**.

## Reproduce

Use Node 22+ and follow the [machine and dependency notes](../goals/README.md#reproduction). The archived traces and browser viewer need no model downloads.

```sh
npm ci
npm run check:data
npm run report:questions
npm run study
npx playwright install chromium
node tests/goal-study.js
```

`npm run train` regenerates the four browser models. The [report](report.js) checks fingerprints of the question model and planner, matches each log to its corpus, checks frame and timeline consistency, runs the saved terminal programs in the VM and compares their outcomes with the recorded browser judgments. It verifies records without remeasuring latency. The reader contains 106 comparison runs, 84 entry and ranking runs, 216 earlier trials and [32 paired everyday trials](../goals/README.md#everyday-goals-in-speech-and-text). Choose **그룹별 비교 질문** or **기록 시작 시점** for the comparison runs. Replay uses captured timestamps and planner states reconstructed at collection time. No audio or third-party weights are in the reader.

To collect live runs, set `CHROMIUM_PATH` for a system Chromium if needed. Use the [CPU model](../generation/README.md#collect-fresh-cpu-runs), [synthesis](../README.md#regenerate-the-synthetic-traces) and [speech setup](../goals/README.md#measure-synthetic-speech) from the earlier studies. Set `PYTHON` and `GENLET_PYTHON` to the recognition and model interpreters. Synthesis can run in a separate environment. Adjust the model paths. The local text runs need only Chromium and npm dependencies.

```sh
node research/goals/browser.js --questions=pilot
node research/goals/browser.js --questions=challenge
node research/goals/browser.js --questions=more

out="$(mktemp -d)"
models=../models
export PYTHON="$(command -v python)"
export GENLET_PYTHON="$PYTHON" GENLET_THREADS=2 OPENBLAS_NUM_THREADS=1
node research/questions/model.js "$models/Qwen3-4B-Instruct-2507-Q4_K_M.gguf" > "$out/full.jsonl"
python research/generation/speech.py --questions --models "$models" --audio "$out/audio"
python research/generation/speech.py --questions --more --models "$models" --audio "$out/audio"
node research/goals/browser.js ko "$models/zip-stream" "$out/audio" "$models/faster-whisper-small" --zipformer --review="$models/zip-batch" --early --questions=challenge --guarded
node research/goals/browser.js ko "$models/zip-stream" "$out/audio" "$models/faster-whisper-small" --zipformer --review="$models/zip-batch" --early --questions=more
```

These commands use the current code. The `--guarded` and `--retest` flags only label files, so use the matching revision to measure an older design. In a disposable checkout add `--write` to the browser driver to replace a corresponding record under [results](../results/questions). For speech, immediately run `node research/goals/freeze.js questions-more-zipformer-ko-review-early-refine` or supply the matching suite name without the extension to preserve the frames. The checked-in results use a warm CPU worker with the optional fixed instruction cache for the pilot and no generation worker on the browser trials.

### Compare the two entry policies

Generate the WAV files once. Run the previous version in a separate checkout with today's instrumentation copied in. Keep the recognition models, Python interpreter and generated audio at absolute paths. The following commands only print results unless you add `--write`. The `--before` flag only names an output and the checked-out code determines behavior.

```sh
root="$PWD"
models="$(cd ../models && pwd)"
out="$(mktemp -d)"
python research/generation/speech.py --order --models "$models" --audio "$out/audio"
git clone --quiet --local "$root" "$out/previous"
git -C "$out/previous" checkout --quiet 67792a0acd9ecfb117673be496dbd0a81f6b628e
cp research/questions/drive.js research/questions/entry.js research/questions/order.jsonl "$out/previous/research/questions/"
cp research/goals/browser.js "$out/previous/research/goals/"
(
  cd "$out/previous"
  npm ci
  node research/goals/browser.js ko "$models/zip-stream" "$out/audio" "$models/faster-whisper-small" --zipformer --review="$models/zip-batch" --early --questions=order --before
)
node research/goals/browser.js ko "$models/zip-stream" "$out/audio" "$models/faster-whisper-small" --zipformer --review="$models/zip-batch" --early --questions=order
```

For new recordings, run `node research/goals/freeze.js before-questions-order-zipformer-ko-review-early-refine` in the previous checkout and `node research/goals/freeze.js questions-order-zipformer-ko-review-early-refine` in the new one, after the corresponding `--write` run. Keep the before and after JSON records and frame snapshots together to run the comparison. No test prompt, expected value or evaluation transcript is imported by the production planner.

### Preview the ending

Use the same paths, synthesis environment and models as above. Install the additional [CPU runtime](../../examples/voice/requirements-tail.txt) in the recognition environment. Set `PYTHON` to that interpreter. The test suite with no weights uses dummy audio and frozen state checks.

```sh
"$PYTHON" -m pip install -r examples/voice/requirements-tail.txt
"$PYTHON" examples/voice/test_tail.py
python research/generation/speech.py --order --ending --models "$models" --audio "$out/audio"
run_speech_test() {
  node research/goals/browser.js ko "$models/zip-stream" "$out/audio" \
    "$models/faster-whisper-small" --zipformer --review="$models/zip-batch" --early "$@"
}
run_speech_test --questions=order --tail
run_speech_test --questions=ending --tail
run_speech_test --questions=ending
```

For a new set of records follow the same `--write` and freeze procedure. The `--tail` flag switches on the extra recognition path and prepends `tail-` to the suite name. The archived figures measure the exact recorded revisions.

### Score two hypotheses

Use the same `run_speech_test` function, audio and paths from the preceding sections. `--words` requires both Korean transducers. It adds `words-` before `tail-` in the suite name.

```sh
"$PYTHON" -m pip install -r examples/voice/requirements-korean.txt
"$PYTHON" examples/voice/test_korean.py
run_speech_test --questions=ending --tail --words
run_speech_test --questions=order --tail --words
```
