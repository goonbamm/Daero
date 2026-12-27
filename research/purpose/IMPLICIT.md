# Bind inputs where they are used

The first guided designer on [the eight exploratory requests](DECODER.md) passed one, as did the outline-first version. Seven compact attempts generated a second program. In x02, the model asked for grouping by an undeclared field. In x06 a name with a space and an undeclared field arrived together. In x08 the formula introduced an undeclared scale variable. Median terminal latency on all eight was 21.79 seconds for full generation and 32.72 seconds for outline first. An error still ends the clock.

## Follow-up design

Each operator can instead carry its own field, and a formula can declare its numeric variables directly in the expression. For example, `by Vineyard | mean Acidity | asc` asks for a text key, a numeric input, a grouped mean and ascending order. No second spelling of either name appears. The compiler expands this into the same validated program. An invalid proposal or `?` goes to the full generator once. An explicit refusal stops. A completed output that does the wrong thing still fails.

- Test this option on the same 8 and 20 visible requests with the same local model, CPU thread count, alternating order, greedy checks, warmed prefix policy, probe code and timing definitions. Compare against a fresh full-program arm in the same run. Include all retries. Verify the pre-published probe and preserve raw outputs and all misses.
- This is a development retest. Request wording and results are already known for the eight. Reviewing the failure modes motivated the design. Use no demonstration from either test set in the new instruction. Do not use a test ID, task list, test mechanism, browser planner or hidden answer to construct model input. Keep changed instructions, grammar and code under version control.
- Separately, run the same pair on a small model if the CPU runtime supports it. Disable the on-disk prefix cache when the architecture requires a recurrent cache, count cold-start time separately and identify the model. Keep this separate from timing on spoken requests.
