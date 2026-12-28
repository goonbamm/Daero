# Three-way browser replay

Use Node.js 22 or newer and a checkout of the frozen graph experiment with Git history. Install dependencies with `npm ci` and Chromium with `npx playwright install chromium`. Alternatively set `CHROMIUM_PATH` to a local Chromium executable. The harness uses a loopback HTTP listener and needs no API keys or downloaded models.

Run each set separately from the repository root. Set `goals` to the path of one committed JSON file.

```sh
set -e
d=research/decomposition
: "${goals:?Set goals to the JSON file for one evaluation set}"
work=$(mktemp -d)
git show ef913a2:demo/Daero.zip > "$work/base.zip"
git show aa69497:research/transformer/Daero-transformer.zip > "$work/pointer.zip"
unzip -p "$work/base.zip" Daero.html > "$work/base.html"
unzip -p "$work/pointer.zip" Daero-transformer.html > "$work/pointer.html"
node scripts/build.js --graph
node "$d/bench.mjs" "$work/base.html" "$work/pointer.html" dist/Daero-graph.html "$goals" "$work/out.jsonl"
node "$d/summary.mjs" "$work/out.jsonl" "$goals"
```

Compare the SHA-256 digests of the three HTML files in the first line of the results against the [frozen builds](PLAN.md). The two reference digests are `0bc96d0e85b3bf6c96e2a221b461ff9c203668babdaa4c8ce9f864fdb846830a` (baseline) and `70afc7daa12c128c30735da493de1f7874b9ab8e24f8505873368d712b5b71cf` (pointer). The goal file is a JSON array of objects with a unique `id` and a nonempty `text`. Only the text enters the app. The harness refuses to overwrite the output file. The summary checks the exact bytes of the supplied goal file against the original run and validates the measurement order. Replaying an exposed set can detect regressions. It cannot establish another first exposure.

## What the harness measures

- **Arms** A, B and C correspond to `arm` 0 (baseline), 1 (pointer) and 2 (graph). Each goal gets six consecutive visits. The order rotates between ABCCBA, BCAACB and CABBAC. The first three visits (`j` 0–2) are the first attempts.
- **Fresh state** comes from a new HTML document for every visit. One browser tab is reused. Each document has a unique query string, HTTP caching is disabled and service workers are blocked. The browser may share process-level resources such as fonts. The server only serves the current in-memory document. The harness blocks other network requests.
- **Load time** (`load`) starts before navigation and ends at the load event as observed by Playwright. It includes local HTTP and automation overhead. Timing starts separately for the app, after fonts settle and two animation frames elapse.
- **Request times** start immediately before dispatching a single input event with the whole goal, followed by a synchronous form submission. The `sync` reading ends as submission returns. The `ms` reading ends at the second subsequent animation frame callback. This is a frame timing proxy. It includes rejected requests and says nothing about whether the right app appeared.
- **Result inspection** occurs after the timing window. The browser saves the visible app text and opens the generation inspector to read the actual executable program or tool definitions. A declined request can keep the starter app visible. Treat `declined` as a failure even if `screen` is populated. Route labels identify proposals, while functional success requires separate interaction checks.
- **Layout checks** compare the complete inline style blocks in each document head, measure desktop document overflow and repeat the width check at 360 × 820 after switching back from the inspector. A margin of one CSS pixel accommodates rounding. These checks alone cannot establish visual quality.
- **Aggregation** pools both visits per goal and arm for timing. The median averages the middle values for even counts and p95 uses nearest rank. The paired statistic matches the same goal and same pass across arms before taking the median of the differences. The speed gate in the protocol uses the differences between arm medians and between arm p95s. All reported times are milliseconds.

A page error, output change on repeat, or overflow stays in the report for review. The primary gate compares the graph arm against baseline on the open set. The median increase must be at most 5 ms and the p95 increase at most 10 ms. Report the composition set separately.

`graphFirst` and `pointerFirst` are first-attempt IDs whose visible routes match the corresponding label. The summary checks for `Graph Transformer` or `분해 모델` before `Transformer`. Declined requests appear in neither list. Verify the compiled source and test behavior separately before counting successes.
