# Restricting the inline grammar

[Plan](FOCUS.md) · [Interaction checks](DECODER.md) · [Other paired experiments](WORKER.md)

Both arms run the same warm local model on three CPU threads with the same user messages, system instructions, adaptive routing and retry policy. Only the focused arm can narrow the inline grammar. Each request is paired. The developer saw all requests before writing the classifier.

A pass requires the final program to respond correctly to changed inputs. The two-second count uses the terminal worker response, including retries. Medians in seconds include errors and misses. Warmup, speech recognition, rendering and the checks themselves are separate.

[Generator revision a1ade4e](https://github.com/goonbamm/realtime-genapp/tree/a1ade4eeccb6c0aab77e203b4ec48b1bffa8807d)

## Additional goals

| Model | Constrained | Adaptive pass | By 2 s | Median s | Focused pass | By 2 s | Median s |
| --- | --- | --- | --- | --- | --- | --- | --- |
| Qwen3.5 0.8B | 8 | 2/8 | 2 | 1.20 | 4/8 | 4 | 1.22 |
| Qwen3.5 2B | 8 | 0/8 | 0 | 6.56 | 0/8 | 0 | 6.36 |
| Qwen3 4B | 8 | 5/8 | 0 | 3.34 | 6/8 | 0 | 3.27 |

## Original requests

| Model | Constrained | Adaptive pass | By 2 s | Median s | Focused pass | By 2 s | Median s |
| --- | --- | --- | --- | --- | --- | --- | --- |
| Qwen3.5 0.8B | 2 | 0/20 | 0 | 3.95 | 1/20 | 1 | 3.48 |
| Qwen3.5 2B | 2 | 4/20 | 0 | 5.88 | 4/20 | 0 | 5.67 |
| Qwen3 4B | 2 | 13/20 | 0 | 14.36 | 13/20 | 0 | 13.60 |

## Each paired attempt

Constrained counts requests that returned at least one short token with a grammar identifier. Open keeps all short forms available. Direct goes straight to the full language. No sketch means the short path returned no text. Retry marks full-program text emitted after a short attempt. An error can follow an initially usable prefix. It receives no credit.

### Additional goals · Qwen3.5 0.8B

Qwen3.5-0.8B-Q4_K_M.gguf on INTEL(R) XEON(R) PLATINUM 8573C, warmup 10.04 s. [Raw pairs](../results/purpose/focus08-extra.jsonl).

| ID | Focus | Adaptive | Focused | Adaptive s | Focused s | Adaptive retry | Focused retry |
| --- | --- | --- | --- | --- | --- | --- | --- |
| x01 | grouped | pass | pass | 1.97 | 1.03 | — | — |
| x02 | temporal | miss | pass | 1.06 | 1.45 | — | — |
| x03 | grouped | miss | miss | 1.03 | 0.94 | — | — |
| x04 | equation | miss | miss | 3.08 | 3.22 | yes | yes |
| x05 | equation | miss | miss | 0.89 | 1.12 | — | — |
| x06 | grouped | pass | pass | 1.27 | 1.21 | — | — |
| x07 | pending | miss | miss | 1.13 | 1.43 | — | — |
| x08 | equation | miss | pass | 1.29 | 1.23 | — | — |

### Additional goals · Qwen3.5 2B

Qwen3.5-2B-Q4_K_M.gguf on INTEL(R) XEON(R) PLATINUM 8573C, warmup 17.03 s. [Raw pairs](../results/purpose/focus2-extra.jsonl).

| ID | Focus | Adaptive | Focused | Adaptive s | Focused s | Adaptive retry | Focused retry |
| --- | --- | --- | --- | --- | --- | --- | --- |
| x01 | grouped | miss | miss | 8.69 | 8.82 | yes | yes |
| x02 | temporal | error | error | 7.64 | 6.25 | yes | yes |
| x03 | grouped | error | error | 6.90 | 6.47 | yes | yes |
| x04 | equation | error | error | 6.46 | 6.54 | yes | yes |
| x05 | equation | error | error | 5.86 | 6.00 | yes | yes |
| x06 | grouped | error | error | 6.66 | 6.60 | yes | yes |
| x07 | pending | error | error | 2.97 | 4.07 | yes | yes |
| x08 | equation | miss | miss | 5.91 | 5.89 | yes | yes |

### Additional goals · Qwen3 4B

Qwen3-4B-Instruct-2507-Q4_K_M.gguf on INTEL(R) XEON(R) PLATINUM 8573C, warmup 7.29 s. [Raw pairs](../results/purpose/focus4-extra.jsonl).

| ID | Focus | Adaptive | Focused | Adaptive s | Focused s | Adaptive retry | Focused retry |
| --- | --- | --- | --- | --- | --- | --- | --- |
| x01 | grouped | pass | pass | 5.38 | 4.79 | — | — |
| x02 | temporal | pass | pass | 3.51 | 3.83 | — | — |
| x03 | grouped | pass | pass | 2.97 | 2.82 | — | — |
| x04 | equation | miss | miss | 14.22 | 3.80 | yes | — |
| x05 | equation | miss | miss | 2.59 | 3.19 | — | — |
| x06 | grouped | pass | pass | 2.38 | 2.19 | — | — |
| x07 | pending | miss | pass | 3.17 | 2.35 | — | — |
| x08 | equation | pass | pass | 3.72 | 3.36 | — | — |

### Original requests · Qwen3.5 0.8B

Qwen3.5-0.8B-Q4_K_M.gguf on INTEL(R) XEON(R) PLATINUM 8573C, warmup 10.05 s. [Raw pairs](../results/purpose/focus08-classic.jsonl).

| ID | Focus | Adaptive | Focused | Adaptive s | Focused s | Adaptive retry | Focused retry |
| --- | --- | --- | --- | --- | --- | --- | --- |
| ko-temp | direct | error | error | 1.85 | 1.71 | — | — |
| en-speed | direct | miss | miss | 6.06 | 5.27 | — | — |
| ko-tip | direct | error | error | 2.57 | 2.59 | — | — |
| en-net | direct | error | error | 4.83 | 5.12 | — | — |
| ko-capacity | direct | error | error | 2.10 | 2.35 | — | — |
| en-queue | direct | miss | miss | 5.30 | 7.24 | — | — |
| ko-score | direct | miss | miss | 4.07 | 4.06 | — | — |
| en-stamp | direct | miss | miss | 3.64 | 2.69 | — | — |
| ko-cycle | direct | error | error | 4.08 | 4.56 | — | — |
| en-ballot | direct | error | error | 4.51 | 4.93 | — | — |
| ko-seats | direct | error | error | 3.88 | 2.69 | — | — |
| en-dispatch | direct | error | error | 3.24 | 3.03 | — | — |
| ko-oven | direct | error | error | 4.12 | 3.89 | — | — |
| en-climb | equation | miss | pass | 1.10 | 1.22 | — | — |
| ko-round | equation | error | error | 5.63 | 7.67 | yes | yes |
| en-flip | direct | error | error | 2.14 | 2.14 | — | — |
| en-weight | open | miss | miss | 1.46 | 1.17 | — | — |
| ko-exchange | direct | error | error | 4.19 | 3.98 | — | — |
| en-inspect | direct | error | error | 3.26 | 3.08 | — | — |
| ko-swap | direct | error | error | 4.03 | 3.90 | — | — |

### Original requests · Qwen3.5 2B

Qwen3.5-2B-Q4_K_M.gguf on INTEL(R) XEON(R) PLATINUM 8573C, warmup 14.52 s. [Raw pairs](../results/purpose/focus2-classic.jsonl).

| ID | Focus | Adaptive | Focused | Adaptive s | Focused s | Adaptive retry | Focused retry |
| --- | --- | --- | --- | --- | --- | --- | --- |
| ko-temp | direct | pass | pass | 2.94 | 2.73 | — | — |
| en-speed | direct | error | error | 4.00 | 4.07 | — | — |
| ko-tip | direct | error | error | 7.89 | 8.15 | — | — |
| en-net | direct | pass | pass | 4.28 | 4.55 | — | — |
| ko-capacity | direct | error | error | 34.23 | 36.94 | — | — |
| en-queue | direct | error | error | 6.33 | 7.47 | — | — |
| ko-score | direct | miss | miss | 3.97 | 3.76 | — | — |
| en-stamp | direct | error | error | 5.78 | 5.90 | — | — |
| ko-cycle | direct | error | error | 6.41 | 5.64 | — | — |
| en-ballot | direct | error | error | 8.00 | 7.96 | — | — |
| ko-seats | direct | error | error | 5.99 | 5.29 | — | — |
| en-dispatch | direct | error | error | 7.51 | 7.25 | — | — |
| ko-oven | direct | error | error | 5.50 | 5.52 | — | — |
| en-climb | equation | pass | pass | 6.16 | 7.87 | yes | yes |
| ko-round | equation | pass | pass | 5.98 | 5.82 | yes | yes |
| en-flip | direct | error | error | 3.89 | 4.03 | — | — |
| en-weight | open | error | error | 5.36 | 5.70 | yes | yes |
| ko-exchange | direct | error | error | 7.90 | 7.68 | — | — |
| en-inspect | direct | error | error | 4.30 | 4.19 | — | — |
| ko-swap | direct | error | error | 4.77 | 5.16 | — | — |

### Original requests · Qwen3 4B

Qwen3-4B-Instruct-2507-Q4_K_M.gguf on INTEL(R) XEON(R) PLATINUM 8573C, warmup 9.52 s. [Raw pairs](../results/purpose/focus4-classic.jsonl).

| ID | Focus | Adaptive | Focused | Adaptive s | Focused s | Adaptive retry | Focused retry |
| --- | --- | --- | --- | --- | --- | --- | --- |
| ko-temp | direct | pass | pass | 8.60 | 8.16 | — | — |
| en-speed | direct | pass | pass | 6.79 | 6.80 | — | — |
| ko-tip | direct | error | error | 15.63 | 16.19 | — | — |
| en-net | direct | pass | pass | 10.88 | 8.68 | — | — |
| ko-capacity | direct | error | error | 22.49 | 23.84 | — | — |
| en-queue | direct | pass | pass | 14.83 | 14.36 | — | — |
| ko-score | direct | miss | miss | 24.77 | 23.08 | — | — |
| en-stamp | direct | pass | pass | 13.14 | 11.65 | — | — |
| ko-cycle | direct | pass | pass | 14.12 | 13.31 | — | — |
| en-ballot | direct | miss | miss | 25.28 | 25.52 | — | — |
| ko-seats | direct | error | error | 10.22 | 9.27 | — | — |
| en-dispatch | direct | pass | pass | 13.40 | 14.15 | — | — |
| ko-oven | direct | miss | miss | 20.22 | 23.16 | — | — |
| en-climb | equation | pass | pass | 6.12 | 6.61 | — | — |
| ko-round | equation | pass | pass | 15.99 | 6.05 | yes | — |
| en-flip | direct | pass | pass | 8.60 | 8.43 | — | — |
| en-weight | open | error | error | 14.61 | 13.89 | yes | yes |
| ko-exchange | direct | pass | pass | 15.46 | 14.42 | — | — |
| en-inspect | direct | pass | pass | 15.64 | 14.66 | — | — |
| ko-swap | direct | pass | pass | 10.13 | 9.74 | — | — |
