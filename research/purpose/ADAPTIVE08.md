# Adaptive compared with full generation

Two resident CPU runs of `Qwen3.5-0.8B-Q4_K_M.gguf` on INTEL(R) XEON(R) PLATINUM 8573C, 3 inference threads, temperature 0. Model SHA-256 `bd258782e35f7f458f8aced1adc053e6e92e89bc735ba3be89d38a06121dc517`. [Plan and predeclared checks](DECODER.md). [Reproduction instructions](DECODER.md#reproduction). [Follow-up design](IMPLICIT.md). This is a development retest. The adaptive arm was run on the worker with the selector enabled.

Times are medians unless marked p95. Pass by 2 s requires a correct terminal response within 2 seconds of worker submission. This is separate from the speech test. Elapsed includes rejections, incomplete streams and all retries. An early error can lower the median. First control includes only attempts that published a usable control, even if a later line failed. A pass requires the terminal program to work with changed inputs. The paired column includes only the same requests solved by both routes. The chunk count includes both attempts and is not a token count. A dash denotes an empty set.

A comparison within the same run is more informative than dividing the historical 41.3 s by one of these times. The hardware, prompts and software changed. Measurements start at request submission to a warm worker and exclude recognition, rendering, the behavioral checks and initial warmup.

## Twenty existing program requests

| Route | Terminal | Pass | Pass by 2 s | Elapsed s | First control s (n) | Pass only s | Both pass s | Stream chunks |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Full | 4/20 | 0/20 | 0/20 | 3.04 | 1.05 (20) | — | — | 44 |
| Adaptive | 6/20 | 0/20 | 0/20 | 2.71 | 1.05 (20) | — | — | 39.5 |

#### Where the time went

| Route | Emitted text | First chunk s | First to last chunk s | Elapsed p95 s |
| --- | ---: | ---: | ---: | ---: |
| Full | 20/20 | 0.65 | 2.35 | 4.65 |
| Adaptive | 20/20 | 0.64 | 2.01 | 4.58 |

The first two times condition on emitting text. The span includes any gap between attempts. The nearest-rank p95 includes all responses and is sensitive to individual requests at these sample sizes.

The browser planner passed 20/20 without the worker. The two model routes both passed 0/20. 2 requests produced a terminal outline without a second generation. Of those, 0 passed. 1 emitted full program text after the compact attempt. The selector sent 17 requests directly to full generation.

On the single fallback request the elapsed times were 3.24 s for full generation and 4.58 s including the first attempt.

Warmup took 7.81 s. The worker reported 0 restored prefixes. [Raw attempts](../results/purpose/adaptive08-classic.jsonl).

| Request | Browser planner | Full | Adaptive | Terminal route | Full s | Adaptive s |
| --- | --- | --- | --- | --- | ---: | ---: |
| ko-temp | pass | none | none | direct | 1.18 | 1.05 |
| en-speed | pass | miss | miss | direct | 3.64 | 3.68 |
| ko-tip | pass | none | none | direct | 2.10 | 2.20 |
| en-net | pass | none | none | direct | 3.64 | 3.42 |
| ko-capacity | pass | none | none | direct | 2.33 | 2.15 |
| en-queue | pass | miss | miss | direct | 5.23 | 5.38 |
| ko-score | pass | miss | miss | direct | 3.93 | 3.93 |
| en-stamp | pass | miss | miss | direct | 3.07 | 2.87 |
| ko-cycle | pass | none | none | direct | 2.78 | 2.75 |
| en-ballot | pass | none | none | direct | 3.34 | 3.33 |
| ko-seats | pass | none | none | direct | 2.47 | 2.65 |
| en-dispatch | pass | none | none | direct | 3.23 | 2.92 |
| ko-oven | pass | none | none | direct | 4.65 | 4.05 |
| en-climb | pass | none | miss | outline | 3.12 | 1.22 |
| ko-round | pass | none | none | fallback | 3.24 | 4.58 |
| en-flip | pass | none | none | direct | 1.36 | 1.30 |
| en-weight | pass | none | miss | outline | 2.84 | 0.92 |
| ko-exchange | pass | none | none | direct | 2.44 | 2.41 |
| en-inspect | pass | none | none | direct | 2.01 | 2.05 |
| ko-swap | pass | none | none | direct | 3.00 | 2.67 |

## Eight additional goals

| Route | Terminal | Pass | Pass by 2 s | Elapsed s | First control s (n) | Pass only s | Both pass s | Stream chunks |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Full | 2/8 | 0/8 | 0/8 | 2.64 | 0.96 (8) | — | — | 39 |
| Adaptive | 8/8 | 2/8 | 2/8 | 0.88 | 0.88 (8) | 0.88 | — | 8.5 |

#### Where the time went

| Route | Emitted text | First chunk s | First to last chunk s | Elapsed p95 s |
| --- | ---: | ---: | ---: | ---: |
| Full | 8/8 | 0.52 | 2.06 | 6.40 |
| Adaptive | 8/8 | 0.48 | 0.41 | 3.14 |

The first two times condition on emitting text. The span includes any gap between attempts. The nearest-rank p95 includes all responses and is sensitive to individual requests at these sample sizes.

The browser planner passed 1/8 without the worker. The two model routes both passed 0/8. 7 requests produced a terminal outline without a second generation. Of those, 2 passed. 1 emitted full program text after the compact attempt. The selector sent 0 requests directly to full generation.

On the single fallback request the elapsed times were 2.23 s for full generation and 3.14 s including the first attempt.

Warmup took 8.62 s. The worker reported 0 restored prefixes. [Raw attempts](../results/purpose/adaptive08-extra.jsonl).

| Request | Browser planner | Full | Adaptive | Terminal route | Full s | Adaptive s |
| --- | --- | --- | --- | --- | ---: | ---: |
| x01 | miss | miss | pass | outline | 6.07 | 0.87 |
| x02 | none | none | miss | outline | 3.03 | 0.90 |
| x03 | pass | none | miss | outline | 2.54 | 0.92 |
| x04 | none | miss | miss | fallback | 2.23 | 3.14 |
| x05 | none | none | miss | outline | 2.69 | 0.84 |
| x06 | none | none | pass | outline | 6.40 | 0.90 |
| x07 | none | none | miss | outline | 2.57 | 0.82 |
| x08 | none | none | miss | outline | 2.59 | 0.87 |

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
