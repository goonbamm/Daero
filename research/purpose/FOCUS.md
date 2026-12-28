# Can fewer legal forms help a small model?

One CPU model and one system prefix serve both arms. The user says what they want. The model names the fields and writes the formula or operation. The [existing adaptive selector](IMPLICIT.md) can run the full language, or try a one-line expression or a set of observations. Several short, fast responses had the wrong structure. The model counted items where a calculation was needed, or asked for a completion date before it would accept an unfinished item.

## One change

On short generations, [a classifier](../../focus.js) reads the question for evidence about the kind of answer it needs. The [worker](../../examples/model/focus.py) can narrow the valid continuations of the same inline grammar. It stores no app examples or entity names in these restrictions. The question, system instruction, initial model state, full-program fallback, and subsequent compiler and interpreter checks stay the same.

| Evidence | Available short form |
| --- | --- |
| A calculated scalar | Numeric expression involving an operation or function |
| First or latest date | A date reduction, with optional grouping |
| A still-unfinished task with no sign of a date or amount | One or two text fields with reversible completion |
| An aggregate across named groups | Grouping keys, a reduction or coverage test and optional ordering |
| Insufficient evidence | The entire short language |

The prior routing decision can still send either arm straight to full generation. Edits and explicit full generation do so unconditionally. Every narrowed language still accepts a refusal and a request to use the longer syntax. No text from the user is interpolated into a grammar. A wrong choice can exclude the right design. This option defaults to off.

## Plan before measuring

- Compare adaptive generation with and without these restrictions on the same warmed worker. Alternate which arm goes first, starting with adaptive. Keep independent runs for Qwen3.5 0.8B, Qwen3.5 2B and Qwen3 4B, each Q4_K_M, three inference threads, greedy grammar checks and no GPU. Use the same model hashes as [the earlier experiments](WORKER.md) and [the declared 2B test](IMPLICIT.md). Collect the extra eight before the original twenty for each model. A restart can only resume at the next complete pair.
- Keep **all 28** requests per model. Some calls take the identical path by design. Report the eight and the twenty separately. Both collections and their earlier results were visible to the implementer. The research question is whether the focused arm has more correct responses by two seconds on the eight development requests for at least one model. An improvement here would still need a separate transfer test.
- Keep the original [behavior checks](DECODER.md) and compare the final programs against changed inputs. A partial control does not qualify. Record both median times to the terminal response across all attempts and the number of successful programs, including those finishing within two seconds. All errors and retries count. Measure from warm-worker submission. Speech, setup, rendering and test execution are outside this clock.
- Save raw attempts, timing and failures. Recreate emitted prefixes, check hashes, apply the behavioral checks, and verify the grammar identifier from the worker's response against the classification of the request. No task ID or expected operation reaches the model. A short attempt that fails before any token can lack a grammar receipt. Keep it in the denominator.
- Preserve accidental regressions. Any later change will be evaluated separately. Direct comparison is meaningful within the same run. CPU time differs across sessions.

## Reproduction

Use the [CPU setup](DECODER.md#reproduction) with the inference environment selected in `GENLET_PYTHON`. In a checkout at the experimental revision run the following, once for each model with a unique output directory. `GENLET_OUTLINE=focused` also selects this mode for the local server. A normal demo or SDK import does not need a model.

```sh
export GENLET_THREADS=3 GENLET_GREEDY_CHECK=1 GENLET_OUTLINE=focused
export OMP_NUM_THREADS=3 OPENBLAS_NUM_THREADS=1
unset GENLET_GPU_LAYERS GENLET_PREFIX_CACHE
out=$(mktemp -d)
for group in extra classic
do
  node research/purpose/decoder.js "$MODEL" "$out/pair-$group.jsonl" "$group"
done
node research/purpose/focus-report.js --prefix="$out/pair"
```

The full-attention model can additionally use the existing private disk cache for fixed prefixes on supported systems. Verify the model interface using `node --test tests/local-model.test.js`. With the Qwen3 4B vocabulary, `GENLET_TEST_GGUF="$FOUR" "$GENLET_PYTHON" examples/model/test_greedy.py` checks the restricted grammars in both CPU samplers.

## Outcome

[All 84 pairs](FOCUS-RESULTS.md) are available with timings and raw worker outputs. The 0.8B model solved 4/8 additional requests within two seconds with the focused grammar and 2/8 without it. The 4B model completed one more working app, a list of unfinished items, at 2.35 seconds. Neither the 2B nor the 4B worker passed an additional request within two seconds. On the original twenty, only two calls per model entered a restricted grammar. Only one additional request passed, on 0.8B. This is an opt-in experiment on familiar requests.

Run `node research/purpose/focus-report.js --check` to replay the attempts, or add `--sources` in a checkout with the generator revision available. In the [offline viewer](../../demo/Daero-models.zip) choose 문법 제한 to compare adaptive and focused responses side by side.
