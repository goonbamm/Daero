# From committed text to a working record app

[Measurement plan](view/INTERACTION.ko.md) · [Examples](view/examples.json) · [Measurement code](view/interaction.mjs) · [All timings](results/interaction.json) · [Offline ZIP](../../../demo/Daero-records-lab.zip?raw=true)

These are four selected, working **development demos**. Ten runs each at two viewport sizes followed a warm-up. They are separate from the 80 new evaluation prompts. All 80 first actions produced the expected values. This does not estimate accuracy or timing on unseen user goals.

| Width | Example | Runs | Button in view | Ready p50 | Ready p95 | Result p50 | Result p95 |
| --- | --- | --- | --- | --- | --- | --- | --- |
| Both | All | 80 | 40 | 33.40 | 44.30 | 67.15 | 69.80 |
| 1280 | All | 40 | 40 | 33.30 | 36.30 | 67.00 | 83.60 |
| 1280 | Reading | 10 | 10 | 33.20 | 34.40 | 67.05 | 68.30 |
| 1280 | Game scores | 10 | 10 | 33.30 | 51.20 | 67.15 | 119.60 |
| 1280 | Walks | 10 | 10 | 33.20 | 33.90 | 66.85 | 67.50 |
| 1280 | Dog walks | 10 | 10 | 33.25 | 47.60 | 67.00 | 83.60 |
| 390 | All | 40 | 0 | 33.50 | 44.30 | 67.30 | 68.50 |
| 390 | Reading | 10 | 0 | 33.55 | 51.80 | 67.30 | 85.80 |
| 390 | Game scores | 10 | 0 | 33.50 | 35.70 | 67.25 | 67.80 |
| 390 | Walks | 10 | 0 | 33.40 | 35.60 | 67.15 | 67.60 |
| 390 | Dog walks | 10 | 0 | 33.75 | 46.10 | 67.30 | 68.50 |

All times are in milliseconds from setting the final request text. Ready includes two animation-frame callbacks and a DOM layout check. Result adds a scripted scroll if needed, a name when required, one numeric entry, an add action, two more frame callbacks and reading the result. The button was below the initial viewport in every 390 × 844 run. Users need to scroll or use the jump link.

Offline headless Chromium 156.0.8078.79 on INTEL(R) XEON(R) PLATINUM 8573C, with one CPU training thread active. Frame callbacks approximate rendering opportunities. No hardware display timing, human interaction delay, actual phone, speech recognition, cold start or network is measured.

## Separate archive audit

On the two fresh trials we replayed all 120 successful model × goal outputs from stored programs, including repeated goals. The [browser probe](../projection/view/inspect.mjs) added 960 other records and changed 57 cutoffs. Independent Python calculations matched 685 displayed numbers in 417 snapshots, including empty tables. These actions did not time or recall a predictor.

[Earlier trial](../factors/TABLES.md) · [Final trial](TABLES.md) · [Browser output](results/observations.json) · [Reproduce](REPRODUCE.md)
