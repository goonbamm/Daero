# Spending fewer tokens on a working app

A local model receives an intention or instruction. Each pair runs the same resident model with the full designer and an alternative, alternating the order per request. The browser planner is disabled. These are development experiments. Compare the arms within one row.

A pass means the terminal program worked after input changes. The 2 s count requires a passing program returned by the worker by that deadline. The last time for each arm is the median to a terminal answer or error, on all requests including retries and misses. Initial warmup, ASR, screen rendering and the test itself are outside this clock. A fast error can lower these medians.

## Twenty existing requests

| CPU model | Alternative | Full pass | Full by 2 s | Full s | Alternative pass | Alternative by 2 s | Alternative s |
| --- | --- | ---: | ---: | ---: | ---: | ---: | ---: |
| Qwen3 4B | [Declared fields](DECODER-RESULTS.md) | 13/20 | 0/20 | 12.84 | 13/20 | 0/20 | 20.10 |
| Qwen3 4B | [Inline fields](BIND4.md) | 13/20 | 0/20 | 17.42 | 10/20 | 0/20 | 18.07 |
| Qwen3.5 0.8B | [Inline fields](BIND08.md) | 0/20 | 0/20 | 3.49 | 0/20 | 0/20 | 3.24 |
| Qwen3 4B | [Adaptive](ADAPTIVE4.md) | 13/20 | 0/20 | 10.90 | 13/20 | 0/20 | 12.38 |
| Qwen3.5 2B | [Adaptive](ADAPTIVE2.md) | 4/20 | 0/20 | 5.27 | 4/20 | 0/20 | 5.94 |
| Qwen3.5 0.8B | [Adaptive](ADAPTIVE08.md) | 0/20 | 0/20 | 3.04 | 0/20 | 0/20 | 2.71 |

Some requests specify actions and constraints, including controls outside the short syntax. The historical 41.3-second result used different instructions, software and load. It cannot serve as the other arm of these paired runs.

## Eight additional goals

| CPU model | Alternative | Full pass | Full by 2 s | Full s | Alternative pass | Alternative by 2 s | Alternative s |
| --- | --- | ---: | ---: | ---: | ---: | ---: | ---: |
| Qwen3 4B | [Declared fields](DECODER-RESULTS.md) | 1/8 | 0/8 | 21.79 | 1/8 | 0/8 | 32.72 |
| Qwen3 4B | [Inline fields](BIND4.md) | 1/8 | 0/8 | 12.47 | 5/8 | 0/8 | 3.78 |
| Qwen3.5 0.8B | [Inline fields](BIND08.md) | 0/8 | 0/8 | 4.46 | 2/8 | 1/8 | 1.94 |
| Qwen3 4B | [Adaptive](ADAPTIVE4.md) | 1/8 | 0/8 | 9.85 | 5/8 | 0/8 | 3.59 |
| Qwen3.5 2B | [Adaptive](ADAPTIVE2.md) | 0/8 | 0/8 | 3.76 | 0/8 | 0/8 | 5.09 |
| Qwen3.5 0.8B | [Adaptive](ADAPTIVE08.md) | 0/8 | 0/8 | 2.64 | 2/8 | 2/8 | 0.88 |

The eight requests include questions about unfamiliar objects, measurement, geometry and collections. Their failure modes informed the later instruction and representation. They cannot estimate performance on unseen tasks.

## What changed

- With declared fields, the model lists inputs and then refers to their names again. A rejected proposal can trigger one full generation.
- With inline fields, the model names an input inside an operation or formula. It can still request the full language.
- The adaptive selector uses the same inline syntax for likely formulas and observations. It can skip directly to the full language. These rows actually run both routes. Separate post-hoc estimates inside the inline reports use the two previously recorded arms.

Run `npm run report:worker` to replay the streams and check each report without a model. In a full Git checkout, `npm run report:worker -- --sources` also compares the recorded worker, instructions, grammar and adapter digests against the following revisions.

- outline · [b6493b2](https://github.com/goonbamm/realtime-genapp/tree/b6493b25a79587414a521dba2fbc7bfe7b5f313b)
- implicit · [b2078b6](https://github.com/goonbamm/realtime-genapp/tree/b2078b6793ea63fed6f433a507509c676768593e)
- adaptive · [47f5e9d](https://github.com/goonbamm/realtime-genapp/tree/47f5e9dcbd4c6861560038cd5fd82cce30fb74a9)

For every request, follow the alternative link to the raw streams, startup and restart costs, fallback frequency, first usable controls and paired successes. [Reproduction](DECODER.md#reproduction) · [Design and limitations](IMPLICIT.md) · [Open-source formats with one shared workload](../comparison/FIVE.md)
