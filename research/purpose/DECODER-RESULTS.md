# Outline first compared with full generation

Two resident CPU runs of `Qwen3-4B-Instruct-2507-Q4_K_M.gguf` on INTEL(R) XEON(R) PLATINUM 8573C, 3 inference threads, temperature 0. Model SHA-256 `3605803b982cb64aead44f6c1b2ae36e3acdb41d8e46c8a94c6533bc4c67e597`. [Plan and predeclared checks](DECODER.md). [Reproduction instructions](DECODER.md#reproduction).

Times are medians unless marked p95. Pass by 2 s requires a correct terminal response within 2 seconds of worker submission. This is separate from the speech test. Elapsed includes rejections, incomplete streams and all retries. An early error can lower the median. First control includes only attempts that published a usable control, even if a later line failed. A pass requires the terminal program to work with changed inputs. The paired column includes only the same requests solved by both routes. The chunk count includes both attempts and is not a token count. A dash denotes an empty set.

A comparison within the same run is more informative than dividing the historical 41.3 s by one of these times. The hardware, prompts and software changed. Measurements start at request submission to a warm worker and exclude recognition, rendering, the behavioral checks and initial warmup.

## Twenty existing program requests

| Route | Terminal | Pass | Pass by 2 s | Elapsed s | First control s (n) | Pass only s | Both pass s | Stream chunks |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Full | 16/20 | 13/20 | 0/20 | 12.84 | 5.57 (20) | 11.02 | 11.02 | 41.5 |
| Outline first | 16/20 | 13/20 | 0/20 | 20.10 | 13.32 (20) | 19.14 | 19.14 | 70.5 |

#### Where the time went

| Route | Emitted text | First chunk s | First to last chunk s | Elapsed p95 s |
| --- | ---: | ---: | ---: | ---: |
| Full | 20/20 | 2.51 | 9.66 | 22.92 |
| Outline first | 20/20 | 2.46 | 17.27 | 35.49 |

The first two times condition on emitting text. The span includes any gap between attempts. The nearest-rank p95 includes all responses and is sensitive to individual requests at these sample sizes.

The browser planner passed 20/20 without the worker. The two model routes both passed 13/20. 1 request produced a terminal outline without a second generation. Of those, 1 passed. 19 emitted full program text after the compact attempt.

On the 19 fallback requests the elapsed medians were 11.57 s for full generation and 20.70 s including the first attempt.

Warmup took 15.44 s. The worker reported 2 restored prefixes. [Raw attempts](../results/purpose/test4-classic.jsonl).
A worker restart after pair 2 took 11.78 s and restored 2 prefixes. Only complete pairs were retained.

| Request | Browser planner | Full | Outline first | Terminal route | Full s | Outline first s |
| --- | --- | --- | --- | --- | ---: | ---: |
| ko-temp | pass | pass | pass | outline | 14.33 | 11.86 |
| en-speed | pass | pass | pass | fallback | 21.98 | 21.74 |
| ko-tip | pass | none | none | fallback | 14.10 | 27.34 |
| en-net | pass | pass | pass | fallback | 7.43 | 18.37 |
| ko-capacity | pass | none | none | fallback | 18.04 | 31.60 |
| en-queue | pass | pass | pass | fallback | 10.68 | 17.88 |
| ko-score | pass | miss | miss | fallback | 19.51 | 26.42 |
| en-stamp | pass | pass | pass | fallback | 11.02 | 20.70 |
| ko-cycle | pass | pass | pass | fallback | 11.57 | 17.28 |
| en-ballot | pass | miss | miss | fallback | 22.92 | 26.91 |
| ko-seats | pass | none | none | fallback | 9.51 | 15.46 |
| en-dispatch | pass | pass | pass | fallback | 16.12 | 35.49 |
| ko-oven | pass | miss | miss | fallback | 23.23 | 47.01 |
| en-climb | pass | pass | pass | fallback | 10.99 | 19.14 |
| ko-round | pass | pass | pass | fallback | 10.34 | 19.49 |
| en-flip | pass | pass | pass | fallback | 7.01 | 9.48 |
| en-weight | pass | none | none | fallback | 9.79 | 15.21 |
| ko-exchange | pass | pass | pass | fallback | 14.81 | 28.38 |
| en-inspect | pass | pass | pass | fallback | 16.32 | 23.60 |
| ko-swap | pass | pass | pass | fallback | 8.88 | 17.04 |

## Eight additional goals

| Route | Terminal | Pass | Pass by 2 s | Elapsed s | First control s (n) | Pass only s | Both pass s | Stream chunks |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Full | 6/8 | 1/8 | 0/8 | 21.79 | 10.34 (6) | 21.08 | 21.08 | 41.5 |
| Outline first | 7/8 | 1/8 | 0/8 | 32.72 | 25.61 (7) | 32.55 | 32.55 | 59.5 |

#### Where the time went

| Route | Emitted text | First chunk s | First to last chunk s | Elapsed p95 s |
| --- | ---: | ---: | ---: | ---: |
| Full | 8/8 | 2.25 | 18.93 | 26.44 |
| Outline first | 8/8 | 2.69 | 30.32 | 44.95 |

The first two times condition on emitting text. The span includes any gap between attempts. The nearest-rank p95 includes all responses and is sensitive to individual requests at these sample sizes.

The browser planner passed 1/8 without the worker. The two model routes both passed 1/8. 1 request produced a terminal outline without a second generation. Of those, 0 passed. 7 emitted full program text after the compact attempt.

On the 7 fallback requests the elapsed medians were 22.50 s for full generation and 32.90 s including the first attempt.

Warmup took 90.50 s. The worker reported 0 restored prefixes. [Raw attempts](../results/purpose/test4-extra.jsonl).

| Request | Browser planner | Full | Outline first | Terminal route | Full s | Outline first s |
| --- | --- | --- | --- | --- | ---: | ---: |
| x01 | miss | miss | miss | fallback | 26.44 | 44.95 |
| x02 | none | miss | miss | fallback | 18.71 | 28.67 |
| x03 | pass | none | miss | outline | 2.96 | 10.34 |
| x04 | none | miss | miss | fallback | 25.54 | 39.17 |
| x05 | none | miss | miss | fallback | 24.17 | 42.43 |
| x06 | none | none | none | fallback | 2.41 | 9.96 |
| x07 | none | miss | miss | fallback | 22.50 | 32.90 |
| x08 | none | pass | pass | fallback | 21.08 | 32.55 |

The [additional checks](extra-check.js) require controls with usable labels. These are the failed checks on terminal programs. Rows without a terminal program are counted in the table.

- x01 · local · `missing or ambiguous /품종|종류|효모|이름|variety|yeast/i`
- x01 · full · `missing or ambiguous /품종|종류|효모|이름|variety|yeast/i`
- x01 · compact · `missing or ambiguous /품종|종류|효모|이름|variety|yeast/i`
- x02 · full · `missing or ambiguous /분재|나무|이름|화분|식물|tree|plant|name/i`
- x02 · compact · `missing or ambiguous /분재|나무|이름|화분|식물|tree|plant|name/i`
- x03 · compact · `missing or ambiguous /활주로|항목|장소|runway/i`
- x04 · full · `wrong calculated result`
- x04 · compact · `wrong calculated result`
- x05 · full · `wrong calculated result`
- x05 · compact · `wrong calculated result`
- x07 · full · `missing or ambiguous /roll|film|item|name|task|필름|이름/i`
- x07 · compact · `missing or ambiguous /roll|film|item|name|task|필름|이름/i`
