# Inline fields compared with full generation

Two resident CPU runs of `Qwen3-4B-Instruct-2507-Q4_K_M.gguf` on INTEL(R) XEON(R) PLATINUM 8573C, 3 inference threads, temperature 0. Model SHA-256 `3605803b982cb64aead44f6c1b2ae36e3acdb41d8e46c8a94c6533bc4c67e597`. [Plan and predeclared checks](DECODER.md). [Reproduction instructions](DECODER.md#reproduction). [Follow-up design](IMPLICIT.md). This is a development retest.

Times are medians unless marked p95. Pass by 2 s requires a correct terminal response within 2 seconds of worker submission. This is separate from the speech test. Elapsed includes rejections, incomplete streams and all retries. An early error can lower the median. First control includes only attempts that published a usable control, even if a later line failed. A pass requires the terminal program to work with changed inputs. The paired column includes only the same requests solved by both routes. The chunk count includes both attempts and is not a token count. A dash denotes an empty set.

A comparison within the same run is more informative than dividing the historical 41.3 s by one of these times. The hardware, prompts and software changed. Measurements start at request submission to a warm worker and exclude recognition, rendering, the behavioral checks and initial warmup.

## Twenty existing program requests

| Route | Terminal | Pass | Pass by 2 s | Elapsed s | First control s (n) | Pass only s | Both pass s | Stream chunks |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Full | 16/20 | 13/20 | 0/20 | 17.42 | 6.11 (20) | 13.68 | 15.09 | 41.5 |
| Inline fields | 17/20 | 10/20 | 0/20 | 18.07 | 13.12 (19) | 22.46 | 22.46 | 36.5 |

#### Where the time went

| Route | Emitted text | First chunk s | First to last chunk s | Elapsed p95 s |
| --- | ---: | ---: | ---: | ---: |
| Full | 20/20 | 2.70 | 13.41 | 30.85 |
| Inline fields | 20/20 | 2.91 | 14.52 | 55.14 |

The first two times condition on emitting text. The span includes any gap between attempts. The nearest-rank p95 includes all responses and is sensitive to individual requests at these sample sizes.

The browser planner passed 20/20 without the worker. The two model routes both passed 10/20. 7 requests produced a terminal outline without a second generation. Of those, 2 passed. 12 emitted full program text after the compact attempt.

On the 12 fallback requests the elapsed medians were 18.51 s for full generation and 23.73 s including the first attempt.

Warmup took 4.60 s. The worker reported 2 restored prefixes. [Raw attempts](../results/purpose/bind4-classic.jsonl).

| Request | Browser planner | Full | Inline fields | Terminal route | Full s | Inline fields s |
| --- | --- | --- | --- | --- | ---: | ---: |
| ko-temp | pass | pass | pass | outline | 7.74 | 4.95 |
| en-speed | pass | pass | miss | outline | 8.21 | 4.44 |
| ko-tip | pass | none | miss | outline | 16.57 | 6.40 |
| en-net | pass | pass | pass | fallback | 8.64 | 32.30 |
| ko-capacity | pass | none | none | none | 21.44 | 4.18 |
| en-queue | pass | pass | pass | fallback | 13.68 | 20.29 |
| ko-score | pass | miss | miss | fallback | 26.30 | 55.14 |
| en-stamp | pass | pass | pass | fallback | 21.76 | 33.69 |
| ko-cycle | pass | pass | miss | outline | 30.85 | 15.34 |
| en-ballot | pass | miss | miss | outline | 33.33 | 7.17 |
| ko-seats | pass | none | none | fallback | 18.26 | 18.23 |
| en-dispatch | pass | pass | pass | fallback | 21.21 | 25.91 |
| ko-oven | pass | miss | miss | fallback | 26.88 | 60.36 |
| en-climb | pass | pass | pass | outline | 16.51 | 10.14 |
| ko-round | pass | pass | pass | fallback | 13.53 | 23.80 |
| en-flip | pass | pass | pass | fallback | 11.07 | 17.92 |
| en-weight | pass | none | none | fallback | 12.88 | 15.06 |
| ko-exchange | pass | pass | pass | fallback | 19.89 | 23.66 |
| en-inspect | pass | pass | pass | fallback | 18.76 | 21.27 |
| ko-swap | pass | pass | miss | outline | 9.86 | 4.31 |

### Adaptive selection on saved pairs

Development replay only. [The selector](../../decode-policy.js) sees the normalized user request. It selects 17 full and 3 compact responses. 2 selected compact requests emitted a second generation.

| Pass | Pass by 2 s | Median from selected arms, s | Pass-only median, s |
| ---: | ---: | ---: | ---: |
| 13/20 | 0/20 | 18.51 | 13.68 |

Compact route: en-climb, ko-round, en-weight.

This is a retrospective calculation over the existing measurements. The selector was designed after seeing results. Real scheduling, token sampling and cache switching can change both timings and results.


## Eight additional goals

| Route | Terminal | Pass | Pass by 2 s | Elapsed s | First control s (n) | Pass only s | Both pass s | Stream chunks |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Full | 6/8 | 1/8 | 0/8 | 12.47 | 6.93 (6) | 16.56 | 16.56 | 41.5 |
| Inline fields | 8/8 | 5/8 | 0/8 | 3.78 | 3.78 (8) | 3.97 | 3.97 | 9 |

#### Where the time went

| Route | Emitted text | First chunk s | First to last chunk s | Elapsed p95 s |
| --- | ---: | ---: | ---: | ---: |
| Full | 8/8 | 1.61 | 10.78 | 16.56 |
| Inline fields | 8/8 | 1.50 | 2.12 | 18.42 |

The first two times condition on emitting text. The span includes any gap between attempts. The nearest-rank p95 includes all responses and is sensitive to individual requests at these sample sizes.

The browser planner passed 1/8 without the worker. The two model routes both passed 1/8. 7 requests produced a terminal outline without a second generation. Of those, 5 passed. 1 emitted full program text after the compact attempt.

On the single fallback request the elapsed times were 14.06 s for full generation and 18.42 s including the first attempt.

Warmup took 20.64 s. The worker reported 1 restored prefixes. [Raw attempts](../results/purpose/bind4-extra.jsonl).

| Request | Browser planner | Full | Inline fields | Terminal route | Full s | Inline fields s |
| --- | --- | --- | --- | --- | ---: | ---: |
| x01 | miss | miss | pass | outline | 13.49 | 6.09 |
| x02 | none | miss | pass | outline | 12.45 | 5.52 |
| x03 | pass | none | pass | outline | 2.36 | 3.24 |
| x04 | none | miss | miss | fallback | 14.06 | 18.42 |
| x05 | none | miss | miss | outline | 12.48 | 2.64 |
| x06 | none | none | pass | outline | 1.49 | 2.32 |
| x07 | none | miss | miss | outline | 11.91 | 3.58 |
| x08 | none | pass | pass | outline | 16.56 | 3.97 |

### Adaptive selection on saved pairs

Development replay only. [The selector](../../decode-policy.js) sees the normalized user request. It selects 0 full and 8 compact responses. 1 selected compact requests emitted a second generation.

| Pass | Pass by 2 s | Median from selected arms, s | Pass-only median, s |
| ---: | ---: | ---: | ---: |
| 5/8 | 0/8 | 3.78 | 3.97 |

Compact route: x01, x02, x03, x04, x05, x06, x07, x08.

This is a retrospective calculation over the existing measurements. The selector was designed after seeing results. Real scheduling, token sampling and cache switching can change both timings and results.


The [additional checks](extra-check.js) require controls with usable labels. These are the failed checks on terminal programs. Rows without a terminal program are counted in the table.

- x01 · local · `missing or ambiguous /품종|종류|효모|이름|variety|yeast/i`
- x01 · full · `missing or ambiguous /품종|종류|효모|이름|variety|yeast/i`
- x02 · full · `missing or ambiguous /분재|나무|이름|화분|식물|tree|plant|name/i`
- x04 · full · `wrong calculated result`
- x04 · compact · `wrong calculated result`
- x05 · full · `wrong calculated result`
- x05 · compact · `missing or ambiguous /tile|square|^side$|타일/i`
- x07 · full · `missing or ambiguous /roll|film|item|name|task|필름|이름/i`
- x07 · compact · `missing or disabled record action`
