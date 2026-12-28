# Can a spoken question become an editable app before the last word?

This is a follow-up to [the first record book study](../fields/RESULTS.md). The earlier 40 questions and all their audio are development material. The first commit publishing **this plan** freezes the new [40 questions](goals.jsonl), interpretation targets, speakers, model and normalizer, speech settings, app and scoring code before any of the 40 strings reach the planner, synthesizer or recognizers. Only the 40 reference programs have been compiled and checked in advance. Together those references pass 450 state checks.

## Population and boundaries

These are developer-authored Korean goals. Their author knows the supported operations. They do not supply input field definitions, control types, code or actions. Use all 40 in order with no retries for wrong outcomes, no after-the-fact relabeling and no dropping ambiguous or hard examples. The last ten intentionally require an implicit field, property or relationship. One preassigned reading may reject a reasonable alternative. The four strata of ten are context, measurements, multiple conditions and implicit requests. There is no claim of a natural frequency distribution or independent user evaluation.

All 40 ask questions expressible with a single projection or reduction on records created in a new app. The system has no external database. A question about a destination might produce a destination field and a minimum price. A price without the ability to record and filter observations would not solve that task. This experiment cannot establish that unrelated app categories work, such as maps, scheduling with conflicts or fetching live fares.

## Procedure

1. Use Node 22 or later and one Chromium installation. Build the ordinary [standalone demo](../../demo/Daero.zip?raw=true) and run [play.js](play.js) once. The offline page sees each complete question via input and submit. Include the first request. Time synchronous handling and two animation frames on all attempts. Exclude page load, typing, later verification and grading.
2. Use the existing [Supertonic 2 generation and trimming code](../generation/speech.py) to render each exact request once, from its fixed seed. Four voice styles F2, M2, F4, M4 have ten requests each, balanced by which policy runs first. Keep 16 kHz mono PCM. Share the waveform within each pair. Store its SHA-256 digest. Do not use these utterances to train either recognizer or any planner.
3. Run [listen.js](listen.js) once with two local speech workers, a fresh Chromium page per attempt and a real-time audio track in place of the microphone. Use the normal Node server and app with no large model worker, provider, task hint or expected query. Both run the same Korean streaming and batch Zipformer graphs with early and tail previews. **Standard** keeps the question-word gate, conventional batch decoding and default review. **Drafts** permits tentative tail readings without a question word, includes short-pause proposals and uses a six-path batch beam with a score of 2.0 for [generic operations](../../examples/voice/operators.txt). It also evaluates whole record-book alternatives in the client. This is a comparison of the complete policies. Individual effects are not identifiable. Run standard first on zero-based indices 0 and 1, drafts first on 2 and 3, repeating by fours.
4. The audio clock starts when the page starts playing the waveform after recognition is ready. Use the earlier of trimmed PCM duration and the browser's audio-ended event as time zero. Include browser playback and capture buffering. A premature endpoint stays final. If the microphone is still active 2.4 seconds after playback, press stop, retain the trial and report it. Count recognition errors as failures. A broken measurement must be disclosed. Preserve completed trials and resume unfinished trials only. Exclude page and model startup.
5. Capture the screen after two animation frame callbacks for each transcript that is still current. The frame times are samples of browser scheduling, not physical display measurements. Discard callbacks superseded before capture. Never read the answer while choosing a transcript. Inspect the generated source via the app's own specification dialog after the last sample. Send only DOM inputs and actions, without answers. All interaction times and grading are outside the latency window.

## Scoring

[Check](screen.js) labels, types, initial values, available controls and title against the inferred book and the rubric. Compare operation, target, filters, thresholds and literals with [the same independent checks](../fields/check.js). Ignore case and field separators, and allow different Korean spacing within field names only. Do not merge mismatched literals, infer synonyms during evaluation, or search alternative transcripts after the fact. Require the final app's actual program to match and all visible output and row-count probes to pass. The probes include matching, failing and boundary rows, filter changes, restoration, editing and deletion. [Audit](audit.js) the stored programs again in the runtime.

Use [stable time](timing.js) as the primary outcome. It is the first sample in the last uninterrupted run of passing samples, conditional on passing the final actions. If the app disappears, is replaced by a failing sample or fails final actions, it gets no credit for earlier frames. A different later source with the same correct behavior is allowed. Report stable successes by speech end, +250 ms, +2 seconds and final, all over 40. Also report the latest sample at each cut, losses after a transient success, per-stratum counts, paired gains and losses, and median and p95 completion times using nearest rank. A negative latency is possible. Conditional latency among successes never replaces unconditional pass counts.

**Pass criteria** require all four of the following. At least 32/40 typed requests must pass. Drafts must reach at least 20/40 by +250 ms and 32/40 by +2 seconds, and beat standard by +250 ms. Report the stricter end-of-speech count regardless. No change to the ambition for arbitrary goals follows from a pass on this narrower study. Publish misses and partial successes with the first logs. Further work on this cohort is exposed development.

## Reproduction

Install the [speech models and tail dependencies](../../examples/voice/README.md#한국어-끝소리-미리-읽기) and [speech synthesizer](../fields/README.md). Set `MODELS` to the parent of `zip-stream`, `zip-batch` and `supertonic-2`. Activate that Python environment, set `PYTHON` if needed, and use Playwright's Chromium or set `CHROMIUM_PATH`. From the root after `npm ci` run the following.

```sh
npm run build
node research/conversation/report.js --reference
work=$(mktemp -d)
questions=research/conversation/goals.jsonl
node research/conversation/play.js "$questions" "$work/first-typed.jsonl"
python research/generation/speech.py --models "$MODELS" --field --everyday \
  --study "$questions" --audio "$work/wav"
node research/conversation/listen.js "$questions" "$work/wav" "$work/first" --pair
node research/conversation/report.js --prefix="$work/first" --audio="$work/wav" --save
```

The static build and the live modules have separate hashes. The speech worker needs no microphone during synthetic testing. Different machines, speech library versions and CPU load can change both timing and selected hypotheses.
