# Validation after the third study

This is a prospective test of **wording transfer in familiar strata**. It cannot change [the previous results](RESULTS.md). The earlier attempts, previous legacy misses and the implementation of the comparison operators were already visible before this study. Most briefs have appeared before. Treat all retests on the earlier texts as development observations.

The main risk we want to measure is solving a familiar problem before an imperfect transcript becomes final. Can the changes around dropped clauses, operand roles and reversible controls survive a new speaker assignment? There is one new draw. This is the last prospective sample of these same 40 strata for this experiment.

## Plan before opening the assignments

1. Use the first 40 assignments from one invocation of [the published sampler](draw.py) with the [original writer and filters](write_cases.py). Keep all utterances, failed attempts, speaker identities and synthesis seeds. No retries for failed cases. A normalized wording collision within this draw or with sets one through three remains in the denominator and counts as a miss. Keep every writer output and report any collisions.
2. The random seed commitment is `e662016ce42ebf3865f8143f34332cffb0bd642fd09378185600c331a52a18ce`. The ordered assignment commitment is `072fff9458fddf48a51d70d261f18404a74a54173547f61cb0daa1885e262e41`. Before inspecting text, audio, output programs or scores, record the accepted-text hash and fix the candidate by Git revision. Do not inspect intermediate outputs until all conditions have completed. If infrastructure interrupts a run before a complete report exists, keep any partial logs outside the scored data and rerun that entire condition. Keep completed conditions.
3. Pair v0.6 `ba62183` and this candidate on identical WAVs and separate typed input. Use the existing 16-case comparison separately. Use [the unchanged timing gates](PROTOCOL.md#timing-and-gates) with 20/40 by +250 ms, 32/40 by +2 s, and 15/16 on legacy audio by +250 ms. Count only retained scripted operations. Apply the same negative-only semantic review as [the previous transfer](TRANSFER.md). Preserve all misses, including missing information in a prompt, malformed utterances and answers that require outside services.
4. Keep the optional model, constructed combinations and UI examples out of speech scores. Inspect structure overlap against 81 developer prompts, training-data boundaries and v0.6 package compatibility separately. The app cannot use task IDs, assignments, writer output text, timing traces, server answers or reference operations to make its choices.

```sh
python3 research/purpose/transfer.py --study validation --dir "$WORK" --draw
python3 research/purpose/transfer.py --study validation --dir "$WORK" --generate --model "$MODEL"
python3 research/purpose/transfer.py --study validation --dir "$WORK" --check
```

## Writer commitment before scoring

The writer produced 50 completions for 40 assignments. The digest of the complete, ordered attempts file is `5d1882889a35ae54f712405a37798ff2f81ef5c1890f91b8c8ce91ad2537b914`. The exact accepted JSON Lines file has SHA-256 `860c6a8cbbdad128383d0e4dd0c2888e0b9cc8ece20f211a1637cf39cac77046`.

The writer's automatic summary reported zero repeats within this draw and two normalized matches with the three earlier sets. Both matches remain in the denominator and get no credit in either arm, including typed input. No replacement draw is permitted. At this stage only aggregate writer counts and file digests were inspected.
