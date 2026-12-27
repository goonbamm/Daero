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

## Final results

The writer commitments were published at [5588754](https://github.com/goonbamm/realtime-genapp/commit/5588754). The candidate was [149ebe6](https://github.com/goonbamm/realtime-genapp/commit/149ebe6), including the 81 [development programs](../results/purpose/design-v4.json). We opened the cases after the legacy and four paired conditions had finished. Both versions used the same audio bytes, with four synthetic voices and one replay per condition.

| 40 questions | By speech end | By +250 ms | By +2 s | Separate text | Legacy by +250 ms |
| --- | ---: | ---: | ---: | ---: | ---: |
| v0.6 | 1 | 1 | 2 | 3 | 14/16 |
| Candidate | 20 | 21 | 26 | 26 | 16/16 |
| Goal | — | 20 | 32 | — | 15/16 |

The short deadline and legacy targets passed. The two-second target missed by six cases. The automatic checker initially credited 33 spoken programs by two seconds and 33 typed programs. The same seven cases lost credit in both conditions.

| Excluded cases | What the original controller missed |
| --- | --- |
| v18 and v40 | The wording matched s10 and s02, respectively. The duplicate rule applies to both arms even when the program works. |
| v09 | A poorly phrased amount did not justify a budget of 100,000 won. We kept the ambiguous question as a miss. |
| v17 | A 10,000 won ceiling became 50,000 won. The script changed the value before checking the ranking. |
| v22 | The question specified one bottle per serving. The app initialized the amount per serving to 80 without a unit. |
| v30 | The user asked for attendees. The app asked for the person in charge. |
| v34 | The user wanted expense categories. The app grouped amounts by place. |

The overlapping counts for speech and text hide one difference each way. v20 worked only when typed. v19 worked only with speech. No additional cases passed after two seconds. At that point the limiting factor on this sample was the program answering the intended question. Reducing the duration of the same unsuccessful attempts would not close the gap.

Twenty-three of 26 successes retained a working interaction before final recognition. The median final transcript arrived 1,790.6 ms after speech ended. In seven cases an initially working interaction was lost during a revision. Only a new retained success counted. The successful programs had 23 distinct structures, all seen among the 50 structures on development prompts. This sample gives no evidence of new program structures.

The [offline viewer](../../demo/Daero-purpose.zip?raw=true) lets you select **최종 검증** and compare the app generated from audio with the one generated from the written request. See the [case-level timings](RESULTS.md#최종-검증--149ebe6), [review notes](../results/purpose/studies.json) and [writer attempts](corpus/validation.attempts). This concludes prospective draws from these task families. Further work with this material is development.
