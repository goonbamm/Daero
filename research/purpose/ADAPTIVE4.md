# Adaptive compared with full generation

Two resident CPU runs of `Qwen3-4B-Instruct-2507-Q4_K_M.gguf` on INTEL(R) XEON(R) PLATINUM 8573C, 3 inference threads, temperature 0. Model SHA-256 `3605803b982cb64aead44f6c1b2ae36e3acdb41d8e46c8a94c6533bc4c67e597`. [Plan and predeclared checks](DECODER.md). [Reproduction instructions](DECODER.md#reproduction). [Follow-up design](IMPLICIT.md). This is a development retest. The adaptive arm was run on the worker with the selector enabled.

Times are medians unless marked p95. Pass by 2 s requires a correct terminal response within 2 seconds of worker submission. This is separate from the speech test. Elapsed includes rejections, incomplete streams and all retries. An early error can lower the median. First control includes only attempts that published a usable control, even if a later line failed. A pass requires the terminal program to work with changed inputs. The paired column includes only the same requests solved by both routes. The chunk count includes both attempts and is not a token count. A dash denotes an empty set.

A comparison within the same run is more informative than dividing the historical 41.3 s by one of these times. The hardware, prompts and software changed. Measurements start at request submission to a warm worker and exclude recognition, rendering, the behavioral checks and initial warmup.

## Twenty existing program requests

| Route | Terminal | Pass | Pass by 2 s | Elapsed s | First control s (n) | Pass only s | Both pass s | Stream chunks |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Full | 16/20 | 13/20 | 0/20 | 10.90 | 4.85 (20) | 10.62 | 10.62 | 41.5 |
| Adaptive | 16/20 | 13/20 | 0/20 | 12.38 | 5.25 (20) | 9.72 | 9.72 | 43.5 |

#### Where the time went

| Route | Emitted text | First chunk s | First to last chunk s | Elapsed p95 s |
| --- | ---: | ---: | ---: | ---: |
| Full | 20/20 | 2.38 | 8.43 | 18.89 |
| Adaptive | 20/20 | 2.14 | 8.93 | 20.19 |

The first two times condition on emitting text. The span includes any gap between attempts. The nearest-rank p95 includes all responses and is sensitive to individual requests at these sample sizes.

The browser planner passed 20/20 without the worker. The two model routes both passed 13/20. 1 request produced a terminal outline without a second generation. Of those, 1 passed. 2 emitted full program text after the compact attempt. The selector sent 17 requests directly to full generation.

On the 2 fallback requests the elapsed medians were 9.26 s for full generation and 13.13 s including the first attempt.

Warmup took 6.93 s. The worker reported 2 restored prefixes. [Raw attempts](../results/purpose/adaptive4-classic.jsonl).

| Request | Browser planner | Full | Adaptive | Terminal route | Full s | Adaptive s |
| --- | --- | --- | --- | --- | ---: | ---: |
| ko-temp | pass | pass | pass | direct | 6.06 | 5.88 |
| en-speed | pass | pass | pass | direct | 5.62 | 5.31 |
| ko-tip | pass | none | none | direct | 12.46 | 12.41 |
| en-net | pass | pass | pass | direct | 8.09 | 7.36 |
| ko-capacity | pass | none | none | direct | 17.38 | 15.93 |
| en-queue | pass | pass | pass | direct | 11.06 | 11.17 |
| ko-score | pass | miss | miss | direct | 18.67 | 18.79 |
| en-stamp | pass | pass | pass | direct | 10.62 | 9.72 |
| ko-cycle | pass | pass | pass | direct | 12.82 | 12.34 |
| en-ballot | pass | miss | miss | direct | 23.22 | 25.97 |
| ko-seats | pass | none | none | direct | 8.54 | 11.59 |
| en-dispatch | pass | pass | pass | direct | 14.81 | 15.27 |
| ko-oven | pass | miss | miss | direct | 18.89 | 20.19 |
| en-climb | pass | pass | pass | outline | 10.75 | 5.77 |
| ko-round | pass | pass | pass | fallback | 9.64 | 13.82 |
| en-flip | pass | pass | pass | direct | 6.64 | 6.46 |
| en-weight | pass | none | none | fallback | 8.88 | 12.45 |
| ko-exchange | pass | pass | pass | direct | 14.27 | 12.96 |
| en-inspect | pass | pass | pass | direct | 15.00 | 15.28 |
| ko-swap | pass | pass | pass | direct | 9.09 | 8.91 |

## Eight additional goals

| Route | Terminal | Pass | Pass by 2 s | Elapsed s | First control s (n) | Pass only s | Both pass s | Stream chunks |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Full | 6/8 | 1/8 | 0/8 | 9.85 | 4.32 (6) | 7.01 | 7.01 | 41.5 |
| Adaptive | 8/8 | 5/8 | 0/8 | 3.59 | 3.59 (8) | 3.53 | 4.26 | 9 |

#### Where the time went

| Route | Emitted text | First chunk s | First to last chunk s | Elapsed p95 s |
| --- | ---: | ---: | ---: | ---: |
| Full | 8/8 | 1.34 | 7.94 | 14.22 |
| Adaptive | 8/8 | 1.95 | 1.73 | 14.70 |

The first two times condition on emitting text. The span includes any gap between attempts. The nearest-rank p95 includes all responses and is sensitive to individual requests at these sample sizes.

The browser planner passed 1/8 without the worker. The two model routes both passed 1/8. 7 requests produced a terminal outline without a second generation. Of those, 5 passed. 1 emitted full program text after the compact attempt. The selector sent 0 requests directly to full generation.

On the single fallback request the elapsed times were 11.46 s for full generation and 14.70 s including the first attempt.

Warmup took 12.70 s. The worker reported 2 restored prefixes. [Raw attempts](../results/purpose/adaptive4-extra.jsonl).

| Request | Browser planner | Full | Adaptive | Terminal route | Full s | Adaptive s |
| --- | --- | --- | --- | --- | ---: | ---: |
| x01 | miss | miss | pass | outline | 9.98 | 5.46 |
| x02 | none | miss | pass | outline | 9.73 | 3.53 |
| x03 | pass | none | pass | outline | 1.50 | 2.52 |
| x04 | none | miss | miss | fallback | 11.46 | 14.70 |
| x05 | none | miss | miss | outline | 14.22 | 3.65 |
| x06 | none | none | pass | outline | 1.61 | 2.47 |
| x07 | none | miss | miss | outline | 10.72 | 3.38 |
| x08 | none | pass | pass | outline | 7.01 | 4.26 |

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
