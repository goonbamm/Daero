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

The shorter route correctly grouped foam heights, found the latest repotting dates, counted sightings, found birds common to every feeder, and scaled a drawing's area. The drawing was the only mutual success. The ink question took a second generation and still failed. The tile question returned a count grouped by board. The roll tracker required a development date before it could add a pending roll. A fast incorrect result stays in the denominator and the time sample. The model saw only each request and its fixed instruction.

The same processor model can have different available CPU time between sessions. In particular, the full-generation reference here was faster than on the first eight-case run. Compare pairs within each run. A model result reaching a worker is a different endpoint from an editable screen after speech.

### Interrupted experiments

The collector still refuses to overwrite an existing output. To continue an interrupted study, use the same settings and file with `GENLET_RESUME=1`. It checks settings, model, source hashes, ordered cases, completed arms and trailing newline. It starts at the next pair in the original order and records the restart metadata on that row. An unfinished pair has no saved result. No recorded row is removed or regenerated.
