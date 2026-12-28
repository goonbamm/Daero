# Adaptive compared with full generation

Two resident CPU runs of `Qwen3.5-2B-Q4_K_M.gguf` on INTEL(R) XEON(R) PLATINUM 8573C, 3 inference threads, temperature 0. Model SHA-256 `aaf42c8b7c3cab2bf3d69c355048d4a0ee9973d48f16c731c0520ee914699223`. [Plan and predeclared checks](DECODER.md). [Reproduction instructions](DECODER.md#reproduction). [Follow-up design](IMPLICIT.md). This is a development retest. The adaptive arm was run on the worker with the selector enabled.

Times are medians unless marked p95. Pass by 2 s requires a correct terminal response within 2 seconds of worker submission. This is separate from the speech test. Elapsed includes rejections, incomplete streams and all retries. An early error can lower the median. First control includes only attempts that published a usable control, even if a later line failed. A pass requires the terminal program to work with changed inputs. The paired column includes only the same requests solved by both routes. The chunk count includes both attempts and is not a token count. A dash denotes an empty set.

A comparison within the same run is more informative than dividing the historical 41.3 s by one of these times. The hardware, prompts and software changed. Measurements start at request submission to a warm worker and exclude recognition, rendering, the behavioral checks and initial warmup.

## Twenty existing program requests

| Route | Terminal | Pass | Pass by 2 s | Elapsed s | First control s (n) | Pass only s | Both pass s | Stream chunks |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Full | 5/20 | 4/20 | 0/20 | 5.27 | 2.10 (20) | 4.52 | 4.52 | 37 |
| Adaptive | 5/20 | 4/20 | 0/20 | 5.94 | 2.23 (20) | 5.10 | 5.10 | 37 |

#### Where the time went

| Route | Emitted text | First chunk s | First to last chunk s | Elapsed p95 s |
| --- | ---: | ---: | ---: | ---: |
| Full | 20/20 | 1.11 | 4.02 | 11.82 |
| Adaptive | 20/20 | 1.18 | 4.74 | 10.55 |

The first two times condition on emitting text. The span includes any gap between attempts. The nearest-rank p95 includes all responses and is sensitive to individual requests at these sample sizes.

The browser planner passed 20/20 without the worker. The two model routes both passed 4/20. 0 requests produced a terminal outline without a second generation. Of those, 0 passed. 3 emitted full program text after the compact attempt. The selector sent 17 requests directly to full generation.

On the 3 fallback requests the elapsed medians were 5.21 s for full generation and 6.54 s including the first attempt.

Warmup took 13.10 s. The worker reported 0 restored prefixes. [Raw attempts](../results/purpose/adaptive2-classic.jsonl).

| Request | Browser planner | Full | Adaptive | Terminal route | Full s | Adaptive s |
| --- | --- | --- | --- | --- | ---: | ---: |
| ko-temp | pass | pass | pass | direct | 3.82 | 2.66 |
| en-speed | pass | none | none | direct | 4.55 | 4.17 |
| ko-tip | pass | none | none | direct | 6.86 | 6.63 |
| en-net | pass | pass | pass | direct | 3.48 | 3.66 |
| ko-capacity | pass | none | none | direct | 33.18 | 34.41 |
| en-queue | pass | none | none | direct | 5.64 | 6.01 |
| ko-score | pass | miss | miss | direct | 4.25 | 3.84 |
| en-stamp | pass | none | none | direct | 5.32 | 5.50 |
| ko-cycle | pass | none | none | direct | 11.82 | 10.55 |
| en-ballot | pass | none | none | direct | 5.96 | 10.34 |
| ko-seats | pass | none | none | direct | 4.71 | 4.56 |
| en-dispatch | pass | none | none | direct | 6.88 | 7.67 |
| ko-oven | pass | none | none | direct | 4.25 | 4.37 |
| en-climb | pass | pass | pass | fallback | 5.48 | 7.96 |
| ko-round | pass | pass | pass | fallback | 5.21 | 6.54 |
| en-flip | pass | none | none | direct | 4.18 | 4.31 |
| en-weight | pass | none | none | fallback | 4.31 | 6.47 |
| ko-exchange | pass | none | none | direct | 8.09 | 8.86 |
| en-inspect | pass | none | none | direct | 4.32 | 4.38 |
| ko-swap | pass | none | none | direct | 5.55 | 5.87 |

## Eight additional goals

| Route | Terminal | Pass | Pass by 2 s | Elapsed s | First control s (n) | Pass only s | Both pass s | Stream chunks |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Full | 2/8 | 0/8 | 0/8 | 3.76 | 1.63 (8) | — | — | 29.5 |
| Adaptive | 2/8 | 0/8 | 0/8 | 5.09 | 2.64 (8) | — | — | 32 |

#### Where the time went

| Route | Emitted text | First chunk s | First to last chunk s | Elapsed p95 s |
| --- | ---: | ---: | ---: | ---: |
| Full | 8/8 | 0.86 | 2.83 | 5.30 |
| Adaptive | 8/8 | 0.80 | 4.07 | 6.12 |

The first two times condition on emitting text. The span includes any gap between attempts. The nearest-rank p95 includes all responses and is sensitive to individual requests at these sample sizes.

The browser planner passed 1/8 without the worker. The two model routes both passed 0/8. 0 requests produced a terminal outline without a second generation. Of those, 0 passed. 8 emitted full program text after the compact attempt. The selector sent 0 requests directly to full generation.

On the 8 fallback requests the elapsed medians were 3.76 s for full generation and 5.09 s including the first attempt.

Warmup took 17.84 s. The worker reported 0 restored prefixes. [Raw attempts](../results/purpose/adaptive2-extra.jsonl).

| Request | Browser planner | Full | Adaptive | Terminal route | Full s | Adaptive s |
| --- | --- | --- | --- | --- | ---: | ---: |
| x01 | miss | miss | miss | fallback | 5.30 | 6.12 |
| x02 | none | none | none | fallback | 3.37 | 5.18 |
| x03 | pass | none | none | fallback | 3.61 | 4.94 |
| x04 | none | none | none | fallback | 3.91 | 5.15 |
| x05 | none | none | none | fallback | 4.20 | 5.02 |
| x06 | none | none | none | fallback | 4.05 | 5.25 |
| x07 | none | none | none | fallback | 1.95 | 2.75 |
| x08 | none | miss | miss | fallback | 3.20 | 4.21 |

The [additional checks](extra-check.js) require controls with usable labels. These are the failed checks on terminal programs. Rows without a terminal program are counted in the table.

- x01 · local · `missing or ambiguous /품종|종류|효모|이름|variety|yeast/i`
- x01 · full · `missing or ambiguous /품종|종류|효모|이름|variety|yeast/i`
- x01 · compact · `missing or ambiguous /품종|종류|효모|이름|variety|yeast/i`
- x08 · full · `missing or ambiguous /area|면적|넓이/i`
- x08 · compact · `missing or ambiguous /area|면적|넓이/i`
