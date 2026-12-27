# A third wording test

The [first experiment](RESULTS.md) missed the two-second gate. So did the first replication. Keep both. The first retest passed, but all successful structures on the replication also occurred in development. This is evidence for reusing known behaviors, with limited evidence of new ones.

## Plan fixed after both results and before the next product changes

Now that 80 of 81 possible briefs have appeared in the two evaluations, a third draw tests transfer to **new phrasings of familiar tasks**. It cannot serve as an independent set of new task families. Use [the same strata, author and selection process](PROTOCOL.md). Randomize once using [transfer.py](transfer.py). The writer receives no information about past responses and the developer does not inspect the draw, completion history, audio or intermediate results before all conditions finish.

- Draw exactly 40 items, one per stratum. Assign the four voices evenly. Keep every result, including malformed utterances. No replacements. If any wording repeats either earlier study or another new item after punctuation and whitespace normalization, retain the row but count it as a miss in the new-wording result. Record the exact match count and all hashes.
- Use the same browser runner, voices, synthesis process and frozen behavior checks. Score all inputs with the v0.6 baseline and the new candidate, both fixed before viewing the new data. Execute both typed and spoken conditions, using identical WAV files. Keep the existing 16 separate. Reuse the thresholds of 20 and 32 on 40, and 15 on 16. Report the speech-end count too.
- Review matching roles and units, including expense vs. income, attendance vs. ownership, dates and times in unrelated fields, removing a person vs. a recorded payment, and preserving supplied amounts. Keep automatic failures. Any exclusions apply to both conditions on the same grounds. The final recognition and the written request are separate observations. An early success must survive changed recognition.
- Count structural novelty separately against the 81 developer sentences. No text from a prospective draw or task identifiers may be used to shape the implementation, including training inputs. Existing failures can motivate general changes, which must be described as such. Retests cannot replace initial measurements.
- Keep this near-transfer result separate from new combinations of operators, fully open requests and the optional decoder. The time to generate model tokens is not a speech score. A threshold on these synthetic trials does not imply a success guarantee for users.

The seed commitment is `8ded7ffca85a3c59b905d6ba3747851f4fb39dc79eceb85fecdd54db5c5752dd`. The ordered assignment commitment is `9b6ec56247962c7ff5860a68de45cbcc78712cd723bf992e8d119135db3d415b`.

```sh
python3 research/purpose/transfer.py --draw --dir "$WORK"
python3 research/purpose/transfer.py --generate --dir "$WORK" --model "$MODEL"
python3 research/purpose/transfer.py --check --dir "$WORK"
```

The 50 writer responses, including rejections, have SHA-256 `3bdf4708971ee89f455623f7ccbadb8a9dca9c527759d994a5caf363025557bf`. The ordered 40 accepted prompts have SHA-256 `1f556545536b4873648d5b3b51019763c6c0b771ea0bc9d86f4dd4b4c9501ff1`. The automatic duplicate check reported no collisions within this set or with the earlier two. Only these counts and hashes were inspected before the evaluation.

An independent new draw uses a random seed. The published seed and completion history allow offline verification without running the model.

## Frozen third candidate

Use `ebe850ab20bc580d776b66071c077f01b7dd99c8` for both the third draw and the separate [operator challenge](CROSSED.md). All 81 developer sources in file order, including failures, have SHA-256 `6226d83b72daa55612305ea68edc7c9a048af65e6fe23f1c75f6e51c8794fb78`. The same package compatibility probe passed on all 7,518 observations. The earlier two sets are now development material. Changes since the previous freeze include volume-aware endpoint handling, clause-level roles, composition of measurements and aggregation, period filters, observed dates, and type inference from suffixes. Neither the third wording nor the assignment of operators has been inspected. Do not inspect the baseline output until all four conditions and the separate regression have finished.

## Results at `ebe850a`

All 40 accepted sentences were new after normalization. The baseline was `ba62183`. The first two studies had already covered 80 of the 81 possible briefs. These figures measure a new way to phrase a largely familiar goal.

| Condition | By speech end | By +250 ms | By +2 s | Separate text |
| --- | ---: | ---: | ---: | ---: |
| v0.6 | 5 | 5 | 5 | 8 |
| Candidate | 27 | 27 | 27 | 29 |

The automatic checks passed 29 spoken requests. Review removed two. One passenger **per trip** had been assigned to total passengers, and a request about previous duplicate chores produced only a prevention rule. Text passed 33 automatic checks. It also lost an activity labeled as a place and an ambiguous daily reading quantity set to 20 pages. We excluded that same daily quantity from the baseline. See [the recorded exclusions](../results/purpose/studies.json) and [case-level timings](RESULTS.md#새-표현--ebe850a).

Among the 27 spoken successes there were 27 distinct syntactic structures. Two were absent from the 50 structures generated on the 81 development requests. This does not show that the system learned two new algorithms. All 27 working edits were retained before speech end. The median final transcript arrived 1,780.5 ms after speech end. If we counted only final transcripts and ignored planning costs, one could have arrived in time for at most 31 of the 40 two-second deadlines.

The first legacy run was interrupted when the host disconnected. It had no completed report. The entire 16-recording run was restarted at the same commit without changing the code or inspecting the new results. Its 14 timely successes miss the 15-case regression floor. A ribbon request ended mid-phrase and a walking question lost its context. The 20-case gate passed, the 32-case gate failed. The full report retains all three sets, including the older retest.
