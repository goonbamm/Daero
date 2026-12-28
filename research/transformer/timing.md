# Three-way browser replay

Run these commands from a checkout with Node.js 22 or newer and the experimental standalone HTML already built at `dist/Daero-transformer.html`. Install dependencies with `npm ci` and Chromium with `npx playwright install chromium`. Alternatively set `CHROMIUM_PATH` to a local Chromium executable. The harness uses a loopback HTTP listener and needs no API keys or downloaded models.

```sh
d=research/transformer
work=$(mktemp -d)
unzip -p demo/Daero.zip Daero.html > "$work/base.html"
unzip -p research/tiny/Daero-tiny.zip Daero-tiny.html > "$work/gru.html"
node "$d/bench.mjs" "$work/base.html" "$work/gru.html" dist/Daero-transformer.html "$d/goals.json" "$work/runs.jsonl"
node "$d/summary.mjs" "$work/runs.jsonl" "$d/goals.json"
```

Compare the HTML digests in the first line of the results against the [frozen builds](PLAN.md). The goal file is a JSON array of objects with a unique `id` and a nonempty `text`. Only the text enters the app. The harness refuses to overwrite the output file. The summary checks the exact bytes of the supplied goal file against the original run and validates the measurement order. Replaying an exposed set can detect regressions. It cannot establish another first exposure.

## What the harness measures

- **Arms** A, B and C correspond to `arm` 0, 1 and 2. Each goal gets six consecutive visits. The order rotates between ABCCBA, BCAACB and CABBAC. The first three visits (`j` 0–2) are the first attempts.
- **Fresh state** comes from a new HTML document for every visit. One browser tab is reused. Each document has a unique query string, HTTP caching is disabled and service workers are blocked. The browser may share process-level resources such as fonts. The server only serves the current in-memory document. The harness blocks other network requests.
- **Load time** (`load`) starts before navigation and ends at the load event as observed by Playwright. It includes local HTTP and automation overhead. Timing starts separately for the app, after fonts settle and two animation frames elapse.
- **Request times** start immediately before dispatching a single input event with the whole goal, followed by a synchronous form submission. The `sync` reading ends as submission returns. The `ms` reading ends at the second subsequent animation frame callback. This is a frame timing proxy. It includes rejected requests and says nothing about whether the right app appeared.
- **Result inspection** occurs after the timing window. The browser saves the visible app text and opens the generation inspector to read the actual executable program or tool definitions. A declined request can keep the starter app visible. Treat `declined` as a failure even if `screen` is populated. Route labels identify proposals, while functional success requires separate interaction checks.
- **Layout checks** compare the complete inline style blocks in each document head, measure desktop document overflow and repeat the width check at 360 × 820 after switching back from the inspector. A margin of one CSS pixel accommodates rounding. These checks alone cannot establish visual quality.
- **Aggregation** pools both visits per goal and arm for timing. The median averages the middle values for even counts and p95 uses nearest rank. The paired statistic matches the same goal and same pass across arms before taking the median of the differences. The speed gate in the protocol uses the differences between arm medians and between arm p95s. All reported times are milliseconds.

A page error, output change on repeat, or overflow stays in the report for review. `transformerFirst` and `gruFirst` are first-attempt IDs whose visible routes match the corresponding label. Neither list counts correct or novel programs.
