# Post-hoc startup experiment

In the preregistered run, C missed both speed margins on the 24 goals. A possible cause is the extra CPU work on first use of the network and fallback, even though the build already discarded one inference at startup.

Run the same protocol a second time on **the already exposed 24 goals**, with the identical A and B builds. Replace C with the same weights, thresholds, compiler and router plus [extra initialization](prewarm.js). Exercise variable-length attention and the fallback on development inputs before the load event. No user input is predicted or saved at startup. Report all submission and load timings for this run separately. Check identical outputs against the first run. A change in any generated source, tools or rejection invalidates an equivalence claim. This follow-up cannot change first-exposure results.

```sh
node scripts/build.js --transformer --prewarm
```

Use the [same benchmark](timing.md) with `dist/Daero-warm.html` as C. The SHA-256 of this HTML is `16b47ea01fcf1c40a1ec719ac16cbb591f45c4a57237b0e59d1b33f860272a88`.
