# Post-hoc startup experiment

In the preregistered run, C missed both speed margins on the 24 goals. A possible cause is the extra CPU work on first use of the network and fallback, even though the build already discarded one inference at startup.

Run the same protocol a second time on **the already exposed 24 goals**, with the identical A and B builds. Replace C with the same weights, thresholds, compiler and router plus [extra initialization](prewarm.js). Exercise variable-length attention and the fallback on development inputs before the load event. No user input is predicted or saved at startup. Report all submission and load timings for this run separately. Check identical outputs against the first run. A change in any generated source, tools or rejection invalidates an equivalence claim. This follow-up cannot change first-exposure results.

```sh
node scripts/build.js --transformer --prewarm
```

Use the [same benchmark](timing.md) with `dist/Daero-warm.html` as C. The SHA-256 of this HTML is `16b47ea01fcf1c40a1ec719ac16cbb591f45c4a57237b0e59d1b33f860272a88`.

## Result

[All observations](warm-runs.jsonl) · [Summary](warm-summary.json) · [Output comparison](audit.json)

| Replayed 24 goals | Baseline | GRU | Prewarmed Transformer |
| --- | ---: | ---: | ---: |
| Second frame median | 50.75 ms | 51.25 ms | 56.70 ms |
| Second frame p95 | 97.7 ms | 101.1 ms | 135.8 ms |
| Median load | 376.7 ms | 460.6 ms | 475.8 ms |

All 144 output comparisons matched, including the arms with no change. The median difference between C and A was +5.95 ms and p95 difference +38.1 ms. Both exceeded the target. The median paired difference was +4.95 ms. The original C and warmed C were measured in separate runs, so we cannot isolate the cause of any change between them. No rollout.
