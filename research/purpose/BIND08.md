# Inline fields compared with full generation

Two resident CPU runs of `Qwen3.5-0.8B-Q4_K_M.gguf` on INTEL(R) XEON(R) PLATINUM 8573C, 3 inference threads, temperature 0. Model SHA-256 `bd258782e35f7f458f8aced1adc053e6e92e89bc735ba3be89d38a06121dc517`. [Plan and predeclared checks](DECODER.md). [Reproduction instructions](DECODER.md#reproduction). [Follow-up design](IMPLICIT.md). This is a development retest.

Times are medians unless marked p95. Pass by 2 s requires a correct terminal response within 2 seconds of worker submission. This is separate from the speech test. Elapsed includes rejections, incomplete streams and all retries. An early error can lower the median. First control includes only attempts that published a usable control, even if a later line failed. A pass requires the terminal program to work with changed inputs. The paired column includes only the same requests solved by both routes. The chunk count includes both attempts and is not a token count. A dash denotes an empty set.

A comparison within the same run is more informative than dividing the historical 41.3 s by one of these times. The hardware, prompts and software changed. Measurements start at request submission to a warm worker and exclude recognition, rendering, the behavioral checks and initial warmup.

## Twenty existing program requests

| Route | Terminal | Pass | Pass by 2 s | Elapsed s | First control s (n) | Pass only s | Both pass s | Stream chunks |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Full | 4/20 | 0/20 | 0/20 | 3.49 | 1.29 (20) | — | — | 44 |
| Inline fields | 11/20 | 0/20 | 0/20 | 3.24 | 2.06 (20) | — | — | 39 |

#### Where the time went

| Route | Emitted text | First chunk s | First to last chunk s | Elapsed p95 s |
| --- | ---: | ---: | ---: | ---: |
| Full | 20/20 | 0.85 | 2.37 | 7.01 |
| Inline fields | 20/20 | 0.64 | 2.60 | 5.59 |

The first two times condition on emitting text. The span includes any gap between attempts. The nearest-rank p95 includes all responses and is sensitive to individual requests at these sample sizes.

The browser planner passed 20/20 without the worker. The two model routes both passed 0/20. 8 requests produced a terminal outline without a second generation. Of those, 0 passed. 12 emitted full program text after the compact attempt.

On the 12 fallback requests the elapsed medians were 3.00 s for full generation and 4.25 s including the first attempt.

Warmup took 10.81 s. The worker reported 0 restored prefixes. [Raw attempts](../results/purpose/bind08-classic.jsonl).

| Request | Browser planner | Full | Inline fields | Terminal route | Full s | Inline fields s |
| --- | --- | --- | --- | --- | ---: | ---: |
| ko-temp | pass | none | miss | outline | 6.09 | 1.14 |
| en-speed | pass | miss | miss | outline | 7.23 | 3.00 |
| ko-tip | pass | none | miss | outline | 3.56 | 1.48 |
| en-net | pass | none | none | fallback | 3.62 | 5.48 |
| ko-capacity | pass | none | none | fallback | 3.04 | 4.88 |
| en-queue | pass | miss | miss | fallback | 7.01 | 7.94 |
| ko-score | pass | miss | miss | fallback | 4.26 | 5.59 |
| en-stamp | pass | miss | miss | fallback | 2.95 | 4.11 |
| ko-cycle | pass | none | miss | outline | 3.47 | 0.89 |
| en-ballot | pass | none | miss | outline | 3.51 | 0.78 |
| ko-seats | pass | none | none | fallback | 2.62 | 3.40 |
| en-dispatch | pass | none | none | fallback | 2.81 | 3.69 |
| ko-oven | pass | none | none | fallback | 4.65 | 5.50 |
| en-climb | pass | none | miss | outline | 3.51 | 1.11 |
| ko-round | pass | none | none | fallback | 4.39 | 4.40 |
| en-flip | pass | none | none | fallback | 1.61 | 2.61 |
| en-weight | pass | none | miss | outline | 3.26 | 1.02 |
| ko-exchange | pass | none | none | fallback | 2.77 | 3.66 |
| en-inspect | pass | none | none | fallback | 2.21 | 3.07 |
| ko-swap | pass | none | miss | outline | 2.73 | 0.93 |

### Adaptive selection on saved pairs

Development replay only. [The selector](../../decode-policy.js) sees the normalized user request. It selects 17 full and 3 compact responses. 1 selected compact requests emitted a second generation.

| Pass | Pass by 2 s | Median from selected arms, s | Pass-only median, s |
| ---: | ---: | ---: | ---: |
| 0/20 | 0/20 | 3.26 | — |

Compact route: en-climb, ko-round, en-weight.

This is a retrospective calculation over the existing measurements. The selector was designed after seeing results. Real scheduling, token sampling and cache switching can change both timings and results.


## Eight additional goals

| Route | Terminal | Pass | Pass by 2 s | Elapsed s | First control s (n) | Pass only s | Both pass s | Stream chunks |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Full | 2/8 | 0/8 | 0/8 | 4.46 | 2.72 (8) | — | — | 39 |
| Inline fields | 8/8 | 2/8 | 1/8 | 1.94 | 1.94 (8) | 1.98 | — | 8.5 |

#### Where the time went

| Route | Emitted text | First chunk s | First to last chunk s | Elapsed p95 s |
| --- | ---: | ---: | ---: | ---: |
| Full | 8/8 | 2.30 | 2.43 | 10.27 |
| Inline fields | 8/8 | 1.36 | 0.40 | 4.54 |

The first two times condition on emitting text. The span includes any gap between attempts. The nearest-rank p95 includes all responses and is sensitive to individual requests at these sample sizes.

The browser planner passed 1/8 without the worker. The two model routes both passed 0/8. 7 requests produced a terminal outline without a second generation. Of those, 2 passed. 1 emitted full program text after the compact attempt.

On the single fallback request the elapsed times were 3.32 s for full generation and 4.54 s including the first attempt.

Warmup took 10.88 s. The worker reported 0 restored prefixes. [Raw attempts](../results/purpose/bind08-extra.jsonl).

| Request | Browser planner | Full | Inline fields | Terminal route | Full s | Inline fields s |
| --- | --- | --- | --- | --- | ---: | ---: |
| x01 | miss | miss | pass | outline | 10.27 | 2.86 |
| x02 | none | none | miss | outline | 5.66 | 1.02 |
| x03 | pass | none | miss | outline | 4.13 | 1.85 |
| x04 | none | miss | miss | fallback | 3.32 | 4.54 |
| x05 | none | none | miss | outline | 4.32 | 2.81 |
| x06 | none | none | pass | outline | 10.05 | 1.10 |
| x07 | none | none | miss | outline | 4.60 | 2.02 |
| x08 | none | none | miss | outline | 3.80 | 0.85 |

### Adaptive selection on saved pairs

Development replay only. [The selector](../../decode-policy.js) sees the normalized user request. It selects 0 full and 8 compact responses. 1 selected compact requests emitted a second generation.

| Pass | Pass by 2 s | Median from selected arms, s | Pass-only median, s |
| ---: | ---: | ---: | ---: |
| 2/8 | 1/8 | 1.94 | 1.98 |

Compact route: x01, x02, x03, x04, x05, x06, x07, x08.

This is a retrospective calculation over the existing measurements. The selector was designed after seeing results. Real scheduling, token sampling and cache switching can change both timings and results.


The [additional checks](extra-check.js) require controls with usable labels. These are the failed checks on terminal programs. Rows without a terminal program are counted in the table.

- x01 · local · `missing or ambiguous /품종|종류|효모|이름|variety|yeast/i`
- x01 · full · `missing or ambiguous /품종|종류|효모|이름|variety|yeast/i`
- x02 · compact · `missing or ambiguous /날짜|분갈이일|분갈일|일자|date/i`
- x03 · compact · `missing or ambiguous /활주로|항목|장소|runway/i`
- x04 · full · `missing or ambiguous /장수|엽서|매수|장|카드|cards?/i`
- x04 · compact · `missing or ambiguous /장수|엽서|매수|장|카드|cards?/i`
- x05 · compact · `missing or ambiguous /tile|square|^side$|타일/i`
- x07 · compact · `no pending list`
- x08 · compact · `missing or ambiguous /factor|ratio|^scale$|배율|비율/i`
