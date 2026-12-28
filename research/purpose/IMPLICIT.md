# Bind inputs where they are used

The first guided designer on [the eight exploratory requests](DECODER.md) passed one, as did the outline-first version. Seven compact attempts generated a second program. In x02, the model asked for grouping by an undeclared field. In x06 a name with a space and an undeclared field arrived together. In x08 the formula introduced an undeclared scale variable. Median terminal latency on all eight was 21.79 seconds for full generation and 32.72 seconds for outline first. An error still ends the clock.

## Follow-up design

Each operator can instead carry its own field, and a formula can declare its numeric variables directly in the expression. For example, `by Vineyard | mean Acidity | asc` asks for a text key, a numeric input, a grouped mean and ascending order. No second spelling of either name appears. The compiler expands this into the same validated program. An invalid proposal or `?` goes to the full generator once. An explicit refusal stops. A completed output that does the wrong thing still fails.

- Test this option on the same 8 and 20 visible requests with the same local model, CPU thread count, alternating order, greedy checks, warmed prefix policy, probe code and timing definitions. Compare against a fresh full-program arm in the same run. Include all retries. Verify the pre-published probe and preserve raw outputs and all misses.
- This is a development retest. Request wording and results are already known for the eight. Reviewing the failure modes motivated the design. Use no demonstration from either test set in the new instruction. Do not use a test ID, task list, test mechanism, browser planner or hidden answer to construct model input. Keep changed instructions, grammar and code under version control.
- Separately, run the same pair on a small model if the CPU runtime supports it. Disable the on-disk prefix cache when the architecture requires a recurrent cache, count cold-start time separately and identify the model. Keep this separate from timing on spoken requests.

## Eight visible development cases on 4B

The [saved pairs](../results/purpose/bind4-extra.jsonl) include all outputs and failures. Replay the terminal programs with `node tests/decoder-restart.test.js`. Both routes used a single local Qwen3-4B-Instruct-2507 Q4_K_M CPU worker, three threads, greedy checks and the predeclared alternating order. Sources were frozen at `b2078b6` with support added to the collection harness to resume after whole pairs. This run completed without a restart.

| Warm request through terminal response | Passed changes | Median over all 8 |
| --- | ---: | ---: |
| Generate the entire program | 1/8 | 12.47 s |
| Declare inputs inside the operation or equation | 5/8 | 3.78 s |

Here the median time to the first nonempty chunk changed little (1.61 to 1.50 seconds). The span between the first and last nonempty chunks, including fallback, went from 10.78 to 2.12 seconds. The elapsed p95 increased from 16.56 to 18.42 seconds. With eight requests the nearest-rank p95 is the maximum. Neither route solved a request within 2 seconds. All durations are conditional on this hardware and workload.

The shorter route correctly grouped foam heights, found the latest repotting dates, counted sightings, found birds common to every feeder, and scaled a drawing's area. The drawing was the only mutual success. The ink question took a second generation and still failed. The tile question returned a count grouped by board. The roll tracker required a development date before it could add a pending roll. A fast incorrect result stays in the denominator and the time sample. The model saw only each request and its fixed instruction.

The same processor model can have different available CPU time between sessions. In particular, the full-generation reference here was faster than on the first eight-case run. Compare pairs within each run. A model result reaching a worker is a different endpoint from an editable screen after speech.

### Interrupted experiments

The collector still refuses to overwrite an existing output. To continue an interrupted study, use the same settings and file with `GENLET_RESUME=1`. It checks settings, model, source hashes, ordered cases, completed arms and trailing newline. It starts at the next pair in the original order and records the restart metadata on that row. An unfinished pair has no saved result. No recorded row is removed or regenerated.

## What happened on the original twenty

The compact-first proposal performed worse on this set. One local 4B run returned **13/20** correct terminal programs with full generation (17.42 seconds median) and **10/20** with inline fields (18.07 seconds). Twelve inline attempts emitted a second, full program. In particular, a language for formulas and records cannot encode arbitrary button actions. Keep the two groups separate. The shorter mode still defaults to off.

## A smaller model

In the [0.8B pairs](BIND08.md), the inline method returned a terminal program for all eight new requests. Only two survived interaction. One finished within two seconds. It grouped bird sightings by feeder and computed an intersection in 1.10 seconds. The other grouped foam measurements in 2.86 seconds. The median for all eight was 1.94 seconds, including the six failures. Full generation passed none and took a median of 4.46 seconds.

On the original twenty, neither setting passed **any** behavior check. The inline method returned 11 terminal programs and the full method returned four. A valid program and an early control are both insufficient evidence of a useful app. These timings do not justify switching the default model to 0.8B.

## Choosing when to try a short form

The [selector](../../decode-policy.js) sees only a normalized request. It sends explicit controls and custom changes to full generation. It can attempt a short form for one formula, a question about observations or a journal. The model still chooses the actual fields and operations. Unsupported capabilities are rejected, edits always use the full language, and an invalid compact draft can still use a single full retry. The worker checks the prompt type before reusing any prefetched user input.

We designed the selector after reading these development results. It initially sends three of the 20 requests and all eight additional ones to the shorter route. The selection is fallible. The inline reports include a **retrospective calculation** that picks a stored arm for each request. This estimate has no new model invocation or timing. It ignores the selector and its cache behavior.

For a separate measured check, freeze the implementation and run full generation and the adaptive selector as a pair, with identical prompts and order to the earlier experiments. Use the original 20 and the eight additional prompts, keep every error and include all fallbacks. Publish the measured runs separately from the offline replay. Never count these developer-visible examples as a test of unseen speech. Set `GENLET_OUTLINE=adaptive` to enable this experiment on your own GGUF server. See [reproduction](DECODER.md#reproduction).

## Measured selection

The [4B worker](ADAPTIVE4.md) solved the same 13 of the original 20 requests in both arms. Two of its three short attempts caused retries. Across all 20 the median rose from 10.90 to 12.38 seconds. On the additional eight the selector tried the short form for every request. It solved five in total, with a median across all eight of 3.59 seconds. None passed within two seconds.

The [0.8B worker](ADAPTIVE08.md) solved two of the eight goals within two seconds and none of the original 20. The short format can deliver an answer quickly but cannot guarantee the chosen operation or field names. We kept the selector off by default. See [the paired comparisons](WORKER.md) and run `npm run report:worker` to replay them.

## A middle-sized model

We will use Qwen3.5 2B Q4_K_M for one more pair on the same eight and twenty developer-visible requests. This model wrote [a separate set of sixteen questions](SITUATIONS.md). None of those sixteen enters the 2B experiment. The hypothesis is that the intermediate size can solve more than two of the eight within two seconds of submission to a resident worker. We will also report both pass counts and the all-request medians, even if the hypothesis fails. The twenty requests include button actions which often require full generation.

Use the [unchanged adaptive revision](https://github.com/goonbamm/realtime-genapp/tree/47f5e9dcbd4c6861560038cd5fd82cce30fb74a9), the [paired collector](DECODER.md#reproduction) and `Qwen3.5-2B-Q4_K_M.gguf` with SHA-256 `aaf42c8b7c3cab2bf3d69c355048d4a0ee9973d48f16c731c0520ee914699223`. Use three CPU threads, greedy checks and no disk cache, with `GENLET_OUTLINE=adaptive`. Collect extra first, then classic. Keep all attempts and measure terminal programs, excluding the browser planner, audio, rendering and initial warmup as in the other pairs. Compare each route to its paired full arm. Differences between sessions, model families and CPU load preclude a controlled comparison of sizes.

### Observed result

The [2B experiment](ADAPTIVE2.md) missed the hypothesis. On the additional eight the short route emitted seven requests for the full syntax and one proposal that reused the same name for two fields. All eight triggered retries. Both arms passed 0/8. The median rose from 3.76 to 5.09 seconds. The original twenty yielded 4/20 passes in both conditions, with medians of 5.27 and 5.94 seconds. No successful terminal program met two seconds in either set or arm. Inspect the raw responses in the [offline comparison](../../demo/Daero-models.zip?raw=true) under **2B · 요청별 선택**.
