# Four UI runtimes on the same CPU and browser

[48-goal study](six/README.md#english) · [Interactive report](../../demo/Daero-calculator-benchmark.zip?raw=true) · [한국어 비교표](../../docs/comparison.md) · [Original protocol](PROTOCOL.md) · [Reader changes](scoring-note.md) · [Raw records](../results/comparison)

## Time to a correct first edit

For the [preregistered 48-goal comparison](SIX-HOUR.ko.md), we ran one warm Qwen3-4B on the same two CPU threads for all five formats. An answer counted by 30 seconds only if a working edit was observed by then and all remaining checks passed. Daero program passed 41/48, OpenUI Lang 40/48, json-render 0/48 and A2UI Lit 0/48. Final counts were 42, 40, 26 and 28. OpenUI's one-case difference was inconclusive. The four OpenUI replies rejected by the character filter all passed unchanged when display labels could contain units and punctuation. This raised OpenUI's final count to 44 in a separate replay. No original edit times exist for those replies. See the [separate label analysis](six/README.md#문법-검사에-따른-차이).

An [untimed audit of every exclusion](json-audit/README.md#english) also recovered one A2UI app. Its unused numeric state key had triggered the host check. That put A2UI at 29 final passes and left json-render at 26. Both formats still had zero by 30 seconds.

[All counts and errors](six/TABLES.md) · [Bounds on missing edit times](latency/README.md#english) · [Reproduce](six/REPRODUCE.md) · [Future run order](replication/README.md#english) · [Earlier five-prompt pilot](FIVE.md) · [Three-input follow-up](transfer/README.md)

## Earlier measurements

We measured two questions. How long did one local model take to write a two-input calculator in each format, and did the resulting program work? Given a complete hand-written program, when could the browser accept an input and keep the correct result? Separate clocks keep model work, browser overhead and recognition latency identifiable. None of these timings rank the products as a whole.

## Scope

The following tables use the current name, Daero. The [original identifiers](../../docs/daero.md), prompts and scores are unchanged. The original runtime comparison used Daero 0.5.3. The [five-format pilot](FIVE.md) and [48-goal study](six/README.md) used Daero 0.7.0.

| Implementation | Setup for this comparison | Logic supplied by the host |
| --- | --- | --- |
| [Daero](../../docs/program.md) 0.5.3 | Default browser renderer and bounded program interpreter | The reference program declares inputs, expressions, state changes and lists. The renderer includes undo and reset. |
| [Thesys OpenUI](https://github.com/thesysdev/openui/blob/5b9dc3dbfb762894a98d3fa5a59c6c1405cf5070/README.md) React Lang 1.4.2 | Stack, Field, Text, Button, Result and Rows. Reactive inputs, arithmetic expressions and Set actions. | Shared React leaf components and an Append function |
| [Vercel json-render](https://github.com/vercel-labs/json-render/blob/6907fa9944d22878bb3b62eb36b4dc1963d45f0b/README.md) React and Core 0.24.0 | Same React leaves. State bindings, computed values and pushState. | Add, subtract, multiply and divide, plus an adjust handler for the counter |
| [A2UI](https://github.com/a2ui-project/a2ui/blob/dcc9f1820f6daacb2b8cd78ef2aa630c7f517651/README.md) protocol 1.0, Lit 0.17.3, Web Core 0.19.1 | Derived basic catalog. A createSurface message carries both model and components. | The four arithmetic functions and handlers for counter changes and list insertion |

See [reference programs](specs.js), [React adapters](react.js), [A2UI messages and adapter](a2ui.js) and [exact package versions](package-lock.json). Shared controls use the two official React renderers. A2UI uses its Lit elements and Daero uses its production widgets. Markup, styles, default controls and included host code differ. These are specific integrations. They do not measure every renderer or every encoding these projects support. The separate package folder keeps all these dependencies out of the playground and SDK.

[bolt.diy](https://github.com/stackblitz-labs/bolt.diy/blob/5b1f276f26c0f116c88833ecf9d36c54a7f1135d/README.md#L120-L136) and [Dyad](https://github.com/dyad-sh/dyad/blob/f205727bdcb93d6cd1167ba15bc75f7f41f7ed85/README.md) build application projects. A product comparison would include setup of the generated project, dependency installation, build, preview and actual interactions. We checked their scope and have no measured timings for them. Voice dictation, support for partial transcripts and retaining an edit through a revision are separate properties.

## Single-model format pilot

| Format | Ordered | By label | Also initial + single edits | Median first chunk | Median completion | Median tokens |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| Daero | 3/4 | 4/4 | 4/4 | 2.41 s | 22.79 s | 42 |
| OpenUI Lang | 3/4 | 4/4 | 4/4 | 2.52 s | 25.79 s | 46.5 |
| json-render | 2/4 | 3/4 | 3/4 | 2.85 s | 77.72 s | 123 |
| A2UI · Lit | 2/4 | 3/4 | 3/4 | 3.54 s | 89.72 s | 166.5 |

One warmed Qwen3-4B-Instruct-2507 Q4_K_M, CPU, two inference threads. For each of four Korean goals, rotate the starting format and generate one answer per format. The user only gives the goal. The **system prompt specifies a two-input calculator** and shows one addition in that format. Each gets an English instruction, native syntax help and the same example task. Prompts and generation limits are in [the frozen revision](https://github.com/goonbamm/Daero/tree/aff198e8e9f36ed85dd180588c866b904f827180/research/comparison). The model receives no answers, judges, tool calls or task-specific hints. We used compact prompts written for this comparison. Default library prompts, generation grammars, local inference shortcuts, agent loops, corrections and retries are disabled.

**Setup.** Loading the model took 14.55 s. Precomputing the four fixed prefixes took 12.40 s for Daero, 13.63 s for OpenUI, 22.48 s for json-render and 26.88 s for A2UI. These one-time steps are excluded from the table.

**Reading the numbers.** The same model handles all formats. Times start after restoring the system prefix, include user prefill and end at the last chunk or timeout. The first-chunk clock ignores empty text. Counts retokenize the visible response with the same Qwen tokenizer. We include failed answers in the latency medians and show the four individual records in the reader. One run per goal gives four observations per format. A p95 would be the maximum. Different prompt lengths, sampling behavior and variation in shared CPU load, including preliminary browser development during the pilot, limit inference. A shorter response can have a wrong formula. Results from this test do not measure either full speech-to-app time or streaming performance.

After decoding, we [replay](replay.js) the original output in the official renderers on an offline page. The [gate](score.js) admits only passive calculator structures from the declared subset. Decoding failure, unrecognized output, blocked structure, browser errors and failed checks stay in the denominator. The judge reads fields and results from the DOM. Primary success needs both input labels in the requested order, a matching result label, correct arithmetic on four input vectors and a retained last result. The label patterns are simple string tests. They can miss synonyms or accept misleading labels. The model generated a reversed input order for the seat calculation in every format. We preserve those original failures. The by-label column replays reversed fields in a separate run. This was added after seeing the first such output. See [what changed](scoring-note.md). The extra independent update check also verifies both initial values and one change at a time.

For the photograph frame, the correct perimeter at width 9 and height 4 is 26. The A2UI-format output asks for multiplication. The json-render-format output asks for a single addition and includes an extra `operation` field outside this harness's allowlist. That response is counted as a **harness rejection** before mounting. We did not test whether json-render itself would accept the extra key. See [raw model answers](../results/comparison/pilot.jsonl) and [DOM readbacks](../results/comparison/replay.jsonl). These observations concern this model, the particular schemas and this benchmark.

## Ready-made program to stable action

| Renderer | Main passes | Median DOM | Median stable | Stable p95 | Within 250 ms | Immediate passes |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| Daero | 144/144 | 2.5 ms | 67.2 ms | 84.7 ms | 144/144 | 36/36 |
| OpenUI Lang | 144/144 | 5.2 ms | 67.1 ms | 84.9 ms | 144/144 | 36/36 |
| json-render | 144/144 | 2.6 ms | 67.2 ms | 84.0 ms | 144/144 | 36/36 |
| A2UI · Lit | 144/144 | 6.8 ms | 67.2 ms | 84.4 ms | 144/144 | 36/36 |

All four implementations kept the first correct result within 250 ms on every primary trial. At 60 Hz the four-frame wait alone takes about 66.7 ms. It dominates the 67.1–67.2 ms medians. The spread is too small to rank the renderers. In the separate CPU experiment even the median first text chunk took over two seconds for every format.

Each framework loads into the same offline Chromium document. A single minified production bundle uses the same React version for the two React bindings. Each run starts at the start of a browser frame with a blank container and a serialized string. The timer includes parsing, building the UI, the automated action and result checks. Page load, model inference, input transport, speech recognition and prior computation of the spec are excluded. No model was decoding during these timed runs. For the exact stylesheet used during measurement see [the original CSS](https://github.com/goonbamm/Daero/blob/ba277fbff66e09c325904d01eeda72dbe4b92652/public/widgets.css). A later accessibility fix removes color transitions when a Daero action button changes availability.

- **Ready** uses observable DOM predicates. It is possible for controls to exist before a user sees them.
- **Stable** includes two animation frames before acting and two after the first correct result. Registering a name adds a frame between typing and pressing the button. These are rendering opportunities. We do not have display or physical input timestamps.
- **Pass** requires all three successive changes, including checking that the last result remains after two frames. We report median and nearest-rank p95 through the first stable effect among completed passes. The deadline numerator also requires the later checks to pass. All attempts count in the denominator.
- **Immediate** is a separate stress condition that skips the two frames before the initial action. A host integration can be responsible for a missed update. We make no claim that misses generalize to other apps. Each task runs 48 times in the primary condition, 12 in the stress condition, plus one warm-up per pair per condition. Repetition measures timing variation on three programs, not generalization to hundreds of requests.

For genuine goal-to-app and speech-end timing the project has [older Daero-only trials](../goals/README.md#everyday-goals-in-speech-and-text) using a different pipeline. The comparison reader counts the known payback label error as a failure in both modes. For the same 16 goals, 6 spoken and 7 typed applications passed within 250 ms. The six spoken successes within 250 ms were all rephrasings of familiar goals (6/8). Applied calculations (0/4) and new formulas (0/4) each had one eventual success. The other runtimes have no corresponding voice measurements.

## Reproduce

Node 22 or later, Python 3.12 for the optional CPU pilot, and a Chromium installation are the main prerequisites. From the checkout root, rebuild the offline reader or recompute the saved metrics without installing renderer packages.

```sh
npm ci
npm run report:comparison
node scripts/comparison.js
npx playwright install chromium
node tests/comparison-browser.js
```

For fresh measurements keep artifacts outside the checkout. A system Chrome or Chromium can be selected with `CHROMIUM_PATH`. Use an otherwise idle system and save the JSONL files, including warm-ups and failures. The exact environment and source fingerprints are included at the top of each recording.

```sh
npm ci --ignore-scripts --prefix research/comparison
out="$(mktemp -d)"
node research/comparison/measure.js 48 > "$out/render.jsonl"
node research/comparison/measure.js 12 --immediate > "$out/immediate.jsonl"
node research/comparison/replay.js --examples
node research/comparison/replay.js > "$out/replay.jsonl"
```

Use the pinned [worker and model setup](../generation/README.md#collect-fresh-cpu-runs) and verify the 4B Q4_K_M hash. No weight files, third-party renderer bundles or API credentials are included. Use a regular interpreter with assertions enabled.

```sh
export OPENBLAS_NUM_THREADS=1 OMP_NUM_THREADS=3
python research/comparison/generate.py "$model" > "$out/pilot.jsonl"
node research/comparison/replay.js "$out/pilot.jsonl" > "$out/new-replay.jsonl"
```

The generated program is data. The reader shows escaped text, never executes submitted code and works offline. The replay script is a local research tool for the trusted datasets produced here. Do not use it as a general sandbox for arbitrary inputs. A downloaded reader contains the saved outputs and tests, with no native inference or renderer installation.
