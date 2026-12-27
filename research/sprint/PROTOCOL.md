# Daero speech-end experiment

Baseline `90e52e1`. Use the same machine, cached local speech models, audio bytes, single-utterance settings and Chromium version. Compare the built-in planner without optional generative workers on **both** builds. The historical 6/16 includes a CPU generation fallback, and is reported separately. ASR uses streaming and batch Korean Zipformer, early, tail and words plus optional Whisper fallback in both conditions. The browser receives a live 16 kHz audio stream. No playback acceleration, preloaded app answers or transcripts sent to the planner. A new page per goal. One attempt in file order per run. Archive errors, timeouts, losses and all original observations.

The development set is [everyday](../goals/everyday.jsonl). Keep the existing six successes (newgear, archive, marathon, buddy, outing, booth) and achieve at least 10/16 on time, with at least two each in the last two groups of four. Require the [existing DOM checks](../goals/open.js) and a meaning check on numeric roles to reject semantic mismatches such as a sales quantity for a payback period. Review units and labels on all passing calculators against the intent before claiming success.

An independent author with no access to production code wrote eight new goals with four applied and four novel calculations. The original file SHA-256 is `991ddb78862658adc5da5d58a377e471b15854c8c0ede434b49f0e209f4f69d6`. Keep this set outside the project until the candidate is frozen. Require two on-time successes per group. Each has prescribed label patterns and three numeric vectors. Match distinct, visible enabled inputs, update them in the DOM, check the same labeled output on all three, tolerance max(0.006, 0.2%). A test set used to tune becomes development data. Freeze another independently written set before any new evaluation.

Use the earlier of the audio end callback and trimmed audio duration. After two animation frames, exercise real controls. The first correct result must survive until final recognition. On loss restart its clock. Negative time means early. Count a case only if the preserved check finishes by +250 ms. Keep all failures in the denominator. Record end-to-end lag, transient failed interactions, losses, and time spent synchronously dispatching speech updates (planner and rendering included, ASR and judging excluded). Report all runs, including unsuccessful attempts. Leave raw historical files untouched.

## Reserve, frozen before reviewing the first validation

A second independent author has sealed a reserve set (SHA-256 `e3f5f7a2874e450ba0a9d79f6cb823129d0bca83767721321b48f52867e6faa8`). The second development run missed one of the six required cases. If the first evaluation is inspected before the next round of tuning, retire all eight of those goals to development and use this entire reserve, under the same scoring and timing rules. Retain the first results along with all misses.

## Further validation

The candidate for the reserve set is `eac8893`. If that set is inspected and further changes are necessary, retire the entire set and report it. A third independent author has prepared an additional unseen set (SHA-256 `13116ef6adf171d026e50c199e4769accc452686430d6c12aa51d47bfa43612b`) in that event. The thresholds, vectors per calculation, denominator and audio procedure stay fixed. Do not use it for a reroll of an unchanged candidate.

## Next independent set

The third validation attempt on `f676c8c` scored 2/4 applied and 1/4 novel. A separate evaluator authored a fourth set while that test was running, with access to past questions to avoid identical prompts. Final SHA-256 `7899fdfec2c88aeafeef3b8487d9208000b822e08de1ada3beaba94ae198579a`. Lock the fourth set before opening the third for development. Since generalization was the remaining hurdle, from attempt three on we run independent speech first, then the everyday regression gate on the identical code if it passes. Failed attempts remain visible.

## Transfer reserve

An additional author fixed SHA-256 `cd315b5f88e176e943f75dbdb6bb830dae7495ac5be9e906b25bf86bbf1792c8` before the fourth validation run. Only open this reserve if another development round becomes necessary. It covers a household cost, time, quantity and measurement in each group. Keep all eight and the same grading rules. A later passing set cannot erase any earlier failures. Report outcomes on all first attempts as well.

## Technical interruption in trial five

The motion unit change was saved at 14:21:49 UTC, 3.9 s after the benchmark process started at 14:21:45 UTC. Browser modules are loaded per page. The code on the first page is therefore uncertain. Before inspecting any content or outcome, classify that pass as mixed, keep its raw data, and repeat the entire set once from a fixed snapshot with the same audio. Use the second pass regardless of which scored higher. Do not tune on either pass before the repeat. The earlier four sets remain development data.

For the fifth set use `15cbbe9` and retain the technical pass as `fifth-mixed` separately. If the corrected pass does not reach the two thresholds and development continues after inspection, another independent author has fixed a sixth set covering the same four domains per group (SHA-256 `ec72f5ca2f1d4c8ea07c2097f638dc5ef990c0857239b5ac703fdef3d03962f3`). No replacement of individual failed questions.

## Seventh reserve

Trial six uses a detached archive of `3a5e8af`. If it must be retired, the next independent transfer set is frozen at SHA-256 `b3b9ce83d64a63d7dba8eb720a590e221135c7696efcc4a6d80a8b5bf0500637`. This author was asked to use familiar mathematical concepts in new domains and untested combinations. No source or result access. The same four everyday categories and thresholds as trial six apply.

## Eighth reserve

Trial six missed all eight. Before trial seven, an independent author sealed another near-transfer set, SHA-256 `9b8dc31f914b3f73b7dd6c040680d6ebb174d9d1d7fd4bde9384473687ab5a24`. Use it only after a further development cycle, with all eight prompts, all three interventions, the same timing rules, and 2/4 in both groups. The scope is short everyday requests in familiar areas with previously untested applications and combinations, not an estimate for arbitrary spoken tasks.

## Focused transfer, if needed after trial eight

A separate author has fixed SHA-256 `e96021964c2467255ee10a8b12b841fd11a137295bfacaee0d32bb3a78852cc1` for a narrower, predeclared study. After eight mixed sets, if both thresholds still have not been reached, focus on monetary situations (ordinary purchases, bills, fares, income and quantities) for the next development cycle. Require four applications and four previously untested combinations of multiple operations. This is **within-domain** transfer and cannot establish broad transfer to the other categories. The author had earlier goal texts for duplicate avoidance, no source or scores. Same independent authoring and scoring protocol. Report all first attempts across domains separately from the focused sample.

A second focused study is sealed before opening the eighth set (SHA-256 `2a23384659f1611931aa7d491d89cfcf54401558e74a677638a93b84b6991772`). Only use after a new design iteration if the ninth set also falls short. The independent author chose four standard uses of spatial measurements and four previously untested combinations involving measurements and an additional physical or economic relationship in crafts, building or home improvement. This has the same transfer limitations as the monetary study. No source or result access.

A further independent set for the same geometry and measurement domain has been sealed (SHA-256 `4966318f4a6169a4a2ea23acc3638c879841972f2b41edf23aeee2a00932f367`). The author was asked for short natural goals, different shapes or practical measurements and novel multi-operation compositions of measurement and a second quantity. If the tenth trial falls short and is opened for debugging, keep its full score as a first attempt. Use the reserve after further improvements. No changes to the grade or the number of interventions.

After the tenth study the same narrow scope (elementary shapes and one conversion by a rate) has an independent reserve with digest `ac9cce41a837eed903e1ef3555db17e38fbbcb5da15f484bf77a70f894cb1007`. The author was asked for short spoken purposes using standard names of shapes and ordinary real quantities, both plane and solid geometry. Four standard applications and four new combinations. Use only if work on the eleventh set's failures requires new held-out questions. In-domain results remain distinct from mixed-domain transfer.

The twelfth candidate is frozen at `2d8d5d4`. For another iteration, an independent author has prepared a reserve of standard geometries and new geometric/rate pairs with the same in-domain limitations as the prior set. SHA-256 `f770b1d35b8a7579db816144888b4c292360ad5c34693e29c457d7f6cee6b1d3`. Use it only after retiring the twelfth set and addressing further failure modes. No per-question selection or new timing conditions.
