# Daero

**Turn a spoken or typed goal into a small browser app.** Change a number or add a record and the result updates in place.

[**Try Daero ↗**](https://goonbamm.github.io/Daero/) · [Inspect a generated app](https://goonbamm.github.io/Daero/#process) · [Speech replay](https://goonbamm.github.io/Daero/#listen) · [Offline ZIP](demo/Daero.zip?raw=true) · [SDK](docs/sdk.md) · [한국어](README.ko.md)

[How it works](#how-a-sentence-becomes-an-app) · [Planner results](#same-inputs-different-calculations) · [Speech](#how-does-daero-hear-a-request) · [48-prompt comparison](#open-source-comparison)

[![Daero turns a 90-day bike savings goal into a tracker. A deposit of ₩90,000 brings progress to 20% and leaves ₩360,000 to save.](docs/media/daero.png)](https://goonbamm.github.io/Daero/)

## Final research results

**GPT agents built all 20 apps in a held-out test.** The agents saw the requests but not the two scenarios per app. Nineteen programs compiled on the first attempt. An agent fixed one compiler error. All 40 scenarios passed without human code edits. The public playground uses a separate local planner.

[Download the 20 apps](research/instant/Daero-Instant.html?raw=true) · [Download the CPU comparison](research/cpu-gen/Daero-CPU.html?raw=true) · [한국어 업데이트 로그](README.ko.md#최종-연구-결과)

Open either HTML file locally. Try app 17 for a table tennis scoreboard that locks at a two-point lead after deuce.

| Experiment | Result |
|---|---|
| [Language and runtime](research/instant/README.ko.md) | Shared UI and compiler. Median **0.17 ms** to compile and prepare the first VM view, excluding generation, speech and rendering. |
| [Lossless compression](research/squeeze/README.ko.md) | 1,056 exact round trips and 6,907 checks. Source size fell **56.8%** including the dictionary and framing, with request text supplied separately. |
| [Small models on CPU](research/cpu-gen/RESULTS.ko.md) | Four Q4 models passed **0/24** free-generation attempts. In a separate simple task set, **12/12** constrained outputs compiled and **2/12** worked. |
| [Streaming speech](research/instant/POLICY.md) | Simulated streaming passed integration tests. The goal of a working app within **300 ms** of speech ending remains unverified. |

<details>
<summary><strong>Development log · 32 milestones</strong></summary>

| # | Update |
|---|---|
| 01 | Started a voice-to-app prototype. |
| 02 | Combined seven built-in tools into the first apps. |
| 03 | Tested open-ended requests beyond those tools. |
| 04 | Profiled a generation path that took 41 seconds. |
| 05 | Unified the Daero name and visual design. |
| 06 | Published the source and demos on GitHub. |
| 07 | Introduced held-out requests to test generalization. |
| 08 | Trained a small model for app generation. |
| 09 | Trained a Transformer to separate state, conditions, operations and actions. |
| 10 | Compared training sets of 32,768 and 300,000 examples. |
| 11 | Ran scaling experiments on Kaggle GPUs. |
| 12 | Tested direct prediction from Zipformer speech features. |
| 13 | Processed streaming speech before utterances ended. |
| 14 | Trained a planner to predict app structure in parallel. |
| 15 | Checked generated plans for missing inputs and conditions. |
| 16 | Contrasted similar wording with different intended behavior. |
| 17 | Linked inputs, operations and outputs in a graph. |
| 18 | Tested variable-length graphs and conditional transitions. |
| 19 | Explored separate state machines for individual entities. |
| 20 | Built the Daero language and compiler. |
| 21 | Tested language coverage on 100 complex requests. |
| 22 | Used CopyGraph to copy names and numbers from requests. |
| 23 | Paired 1,016 Korean requests with runnable programs. |
| 24 | The 423,724-parameter Clause Transformer passed 0 of 20 fresh requests. |
| 25 | GPT agents implemented all 20 previously failed requests with access to checks. |
| 26 | GPT agents passed 40 scenarios for 20 independently authored requests. |
| 27 | Verified early generation, incremental compilation and cancellation on simulated streams. |
| 28 | Measured a median of 0.17 ms to compile and prepare the initial VM view. |
| 29 | Restored 1,056 programs byte for byte and passed 6,907 behavioral checks. |
| 30 | Compared four small CPU models. None of 24 free-generation attempts passed. |
| 31 | All 12 grammar-constrained outputs compiled and two passed behavior checks. |
| 32 | Archived model outputs, failures, interactive demos and reproduction steps. |

</details>

## Try it in 30 seconds

The [playground](https://goonbamm.github.io/Daero/) opens with the Korean equivalent of “I want to save ₩450,000 for a bike in 90 days.” Daero extracts the target and deadline, adds a deposit button and calculates how much you need to save each day.

1. Change **금액** (amount) to `90000` and press **저축** (save). Progress reaches 20% and the daily target drops from ₩5,000 to **₩4,000**.
2. Open **생성 과정** (how it was built) to inspect the fields and formulas. Switch back to **실행 화면** (live app). Your deposit is still there.
3. Choose **명세 → HTML 저장** to keep a standalone copy. The file contains the program and its defaults. Entries stay in the current tab and disappear on reload.

Daero takes its name from the Korean phrase *말하는 대로*, “as you say it.” The interface is in Korean and the planner also understands some English requests. Text works without an account or API key, including in the [offline build](demo/README.md).

## How a sentence becomes an app

[Open the glassware example](https://goonbamm.github.io/Daero/#process). The request translates to “For glass cups only, show the average thickness and maximum weight by maker.” Each phrase changes what the app does.

| Phrase | What Daero builds |
| --- | --- |
| “Glass cups only” | A material field on every entry and an editable filter set to glass. |
| “By maker” | A maker field and a table with one row per maker. |
| “Average thickness and maximum weight” | Two numeric inputs and two calculations for each group. |

```mermaid
flowchart LR
  A["Request"] -->|Infer fields and operations| B["Outline"]
  B -->|Compile| C["Program"]
  C -->|Render| D["Inputs and table"]
  D -->|Add a row or edit a filter| C
```

<details>
<summary>Inspect the live outline, compiled behavior and sample rows</summary>

### While you speak

A [session](public/session.js) receives the full transcript on each update. This lets the speech recognizer revise earlier words. A [local planner](public/intent-planner.js) uses small trained models and rules to identify field names, roles and operations. When a partial request is usable, Daero can show a preview. The final transcript commits the design.

Here is the actual [outline](docs/outline.md) after the request reaches “average thickness.” A `#` marks a numeric field.

```text
제작자 두께# 재질 | by 제작자 | mean 두께 | where 재질 = 일치_재질 유리
```

Adding “and maximum weight” introduces a field, `무게#`, and an operation, `max 무게`.

```text
제작자 두께# 무게# 재질 | by 제작자 | mean 두께 | max 무게 | where 재질 = 일치_재질 유리
```

### When you interact

The [compiler](public/outline.js) turns the outline into a [program](docs/program.md) that checks inputs, appends records, filters them and calculates each group’s results. A [bounded interpreter](public/program.js) executes a fixed set of instructions. The [renderer](public/program-view.js) lays out inputs, actions and results using shared styles. Expand **실행 코드 보기** in the inspector to read the generated program.

[Run the example](https://goonbamm.github.io/Daero/#glass) and press **추가** (add) for each row.

| 제작자 · Maker | 두께 · Thickness | 무게 · Weight | 재질 · Material |
| --- | ---: | ---: | --- |
| 하린 | 3 | 240 | 유리 |
| 도윤 | 6 | 280 | 도자기 |
| 하린 | 2 | 215 | 유리 |

The glass filter returns **하린, 2.5, 240**. Change **일치 재질** to `도자기` (ceramic) and the table shows **도윤, 6, 280**. The same program recomputes over the same three entries without calling a model again.

</details>

## Same inputs, different calculations

A taxi refund capped **per ride** uses the same fields as one capped **per person**. The order of operations changes the result. The two amounts below come from reference apps. The relation planner missed both requests.

[![A per-ride cap pays ₩14,000. A per-person cap pays ₩10,000. The relation planner missed both.](docs/media/intent-en.svg)](docs/media/intent-en.svg)

**Why work on candidate generation first?** Of 64 Korean development requests, 33 produced no candidate, 19 had incompatible or missing inputs and five failed other checks. Even accepting any of four candidates gave **7 passes**, exactly as many as taking the first choice. The next step is to infer the fields and order of operations directly.

| Existing path | Text passes / 64 | Speech passes / 128 | Manual stop to code, p95 |
| --- | ---: | ---: | ---: |
| Release planner | 4 | 4 | 94.6 ms |
| Research planner including fallback | 9 | 8 | 94.3 ms |
| Direct prediction from Zipformer features | N/A | 0 | 71.3 ms |

Each of 32 scenarios has two goals, spoken in two synthetic voices each. A pass requires correct results across changes to inputs and actions. All speech paths shared a local Zipformer encoder. Warm CPU estimates combine measured packet processing and queueing, including incorrect apps and declines.

**How long after speech ends?** Automatic endpointing cut 13 of 128 clips short. For the other 115, the research path took an estimated **1.75 seconds at p95** from audio end to a browser frame opportunity, including the silence wait. Phone latency remains unmeasured.

**Data preparation** · Of 1,024 AI-authored first requests, 640 remain after holding out scenarios with overlapping computations or disputed interpretations. We checked 320 reference apps across the training and development sets against independent calculations at 20,486 states. These are development results for existing models. Human review and training on the new data are pending.

[Baseline code](https://github.com/goonbamm/Daero/tree/929a3619be30b7f57f6331cbde125787cfa09033) · [Relation planner](research/relations/README.md#english) · [Speech path](research/acoustic/incremental/scope/README.md#english) · [Corpus and checks](research/intent-data/README.md#english) · [Report in Korean](research/intent-data/REPORT.ko.md)

## How does Daero hear a request?

**The public demo’s planner receives text.** The speech recognizer handles the audio waveform. The [microphone handler](public/app.js) reads interim and final transcripts from the browser’s Web Speech API. A recognizer can revise earlier words, so the [session](public/session.js) receives the entire current transcript on each update. Typing skips recognition.

[![Browser or optional local speech recognition produces text. The release and lab planners each turn the Korean request for team totals into an interactive table.](docs/media/daero-voice-en.svg)](docs/media/daero-voice-en.svg)

- **Default microphone.** The browser provides `SpeechRecognition` or `webkitSpeechRecognition`. It chooses the engine and may send audio to an external service. Daero has no access to that engine’s internal encoder or weights. [Privacy and security](SECURITY.md)
- **[Optional local server](examples/voice/README.md).** A separate installation runs Vosk or [Zipformer](examples/voice/zipformer.py) on 80 ms blocks of 16 kHz mono PCM audio. In Zipformer, a joiner combines the audio encoder’s output with the decoder’s representation of previous tokens to predict the next token.
- **[Streaming speech research](research/acoustic/incremental/scope/README.md#english)** opens editable fields from 80 ms packets of Korean microphone audio. Three predictors with 296,317 parameters share a frozen Zipformer. In the [fourth CPU trial](research/acoustic/incremental/scope/RESULTS.ko.md), the model passed 95/120 synthetic record requests, with 89 ready before speech ended. It committed 9 incorrect apps on 60 unsupported requests and solved [0/36 unrestricted goals](research/acoustic/incremental/scope/results/FREE.ko.md). [Compare three methods on your own voice](research/acoustic/selfcheck/README.md), [replay six paths offline](research/acoustic/incremental/scope/results/replay.html?raw=true) or see the [third trial](research/acoustic/incremental/agreement/README.md#english).

The two planners in the diagram belong to different builds. The **public demo** uses the default planner below. The [research build](research/relations/README.md#english) uses 32-dimensional character-fragment embeddings to rank rule-generated plans. Its 99,496 parameters belong to the ranker alone. The example translates the Korean prompt `팀별 점수 합계를 보여 줘`.

**Try your voice locally.** With Node 22+ and [uv](https://docs.astral.sh/uv/getting-started/installation/), run this from the checkout and open `http://127.0.0.1:8787/check` in Chromium on the same computer. [First use](research/acoustic/selfcheck/README.md) downloads 126.3 MiB of Korean speech model files plus Python dependencies. This scorecard processes audio on your device.

```sh
uv run research/acoustic/try_voice.py --download
```

## What runs in the browser?

Daero combines task-specific predictors with rules. **The default text planner has no pretrained base LLM.** Ridge regression and averaged perceptrons identify cues and field roles. An arithmetic classifier and convolutional parsers interpret quantities and record queries. A compiler builds the executable program.

| Measurement | Size |
| --- | ---: |
| Stored coefficients across 11 models | 320,701 |
| Model data files | 1,201,977 bytes (1.15 MiB) |
| Standalone HTML including code, artwork and example audio | 3,693,310 bytes (3.52 MiB) |

The count sums stored weights and biases across different architectures. File sizes are uncompressed and exclude speech recognition and optional generators. See the [per-model breakdown and training methods](docs/models.md) or run `npm run size:models` from a checkout.

## Run from source

Node.js 22 or newer is enough to run the [walkthrough](examples/trace.mjs) and the demo server.

```sh
git clone https://github.com/goonbamm/Daero.git
cd Daero
node examples/trace.mjs
npm start
```

The script prints both outlines and verifies the results for glass and ceramic. Open [localhost](http://127.0.0.1:3000) to try your own request. [Tests and setup](CONTRIBUTING.md) · [Deploy to GitHub Pages](docs/pages.md) · [Optional models](docs/model.md)

## Embed Daero

Run `npm install github:goonbamm/Daero` in a project that supports ES modules and CSS imports. Add `<div id="app"></div>` to your page. The following example uses the playground’s planner to answer this question.

> What is the average depth where coating is amber and diameter is greater than 8?

```js
import { mount } from 'realtime-genapp/browser'
import { createIntentPlanner } from 'realtime-genapp/intent'
import 'realtime-genapp/widgets.css'

const planner = createIntentPlanner()
const app = mount(document.querySelector('#app'), { ...planner, language: 'en' })
const goal = 'What is the average depth where coating is amber and diameter is greater than 8?'
app.session.begin().commit(goal)
```

Add two amber samples with depth and diameter pairs of `(10, 8)` and `(20, 9)`. Only the second diameter exceeds 8, so the answer is **20**. Lower the threshold to 7 and the answer becomes **15**. Call `app.destroy()` when unmounting. The repository is named `Daero`. The npm package retains the identifier `realtime-genapp` for [compatibility](docs/sdk.md).

## What works today

Daero is a research project for small apps such as trackers, calculators and record books. It can miss conditions or infer the wrong calculation even when the screen appears quickly. General app generation and access to external services remain outside its reliable scope.

<details>
<summary>Earlier results on 72 text requests and 40 speech samples</summary>

In a [first-exposure evaluation](research/unseen/README.md), independent AI authors wrote 72 Korean requests after the implementations were frozen. The baseline was the earlier Daero planner [99f8565](https://github.com/goonbamm/Daero/commit/99f8565d4b49d77ebe8c1006721240934711f269). The candidate was [f094632](https://github.com/goonbamm/Daero/commit/f0946329c34a3cfcbd69a0fe72f2673994715f5e). Both received the same requests and were scored on the first attempt. Frame time runs from text input to the second animation frame and includes incorrect apps.

| Request family | Passed, baseline → candidate | Median frame time | p95 |
| --- | ---: | ---: | ---: |
| Conditional records | 0/40 → 11/40 | 29.4 → 29.6 ms | 55.4 → 65.8 ms |
| Grouped analysis | 0/20 → 1/20 | 28.4 → 28.8 ms | 43.7 → 49.5 ms |
| Open-ended goals | 0/12 → 0/12 | Unmeasured | Unmeasured |

A [separate speech experiment](research/conversation/RESULTS.md) tested whether the first correct action worked within 250 ms of speech ending. Both policies used the same Zipformer speech models. The standard policy passed 2 of 40 synthetic utterances. The [draft policy](research/conversation/PLAN.md), including short-pause proposals and wider decoding, passed 6 of 40.

</details>

### Open-source comparison

**Can you change a value and get the right answer within 30 seconds?** Two independent AI authors wrote 48 new Korean calculator requests. A warm local Qwen3-4B-Instruct-2507 Q4_K_M ran once per format per request on two CPU threads, with the browser planner disabled. We specified two inputs and one result. The model chose the field names and arithmetic.

A first edit counted only if the app also passed the label, input order, initial value, later edit and retention checks. Generation times include failed attempts.

| Format | By 10 s | By 30 s | By 60 s | Final passes | Generation p50 | Generation p95 |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| Daero program | 0/48 | 41/48 | 42/48 | 42/48 | 17.15 s | 22.82 s |
| OpenUI Lang | 0/48 | 40/48 | 40/48 | 40/48 | 19.76 s | 26.21 s |
| json-render | 0/48 | 0/48 | 26/48 | 26/48 | 43.52 s | 57.91 s |
| A2UI · Lit | 0/48 | 0/48 | 20/48 | 28/48 | 59.34 s | 83.24 s |
| Daero outline | 7/48 | 37/48 | 37/48 | 37/48 | 11.98 s | 16.28 s |

**The harness excluded five working replies.** [Checking all 27 exclusions](research/comparison/json-audit/README.md#english) recovered four OpenUI replies with label symbols and one A2UI reply with an unused state key. All five ran unchanged. Post hoc final counts were **OpenUI 44, Daero program 42, A2UI 29 and json-render 26**. Missing edit times put OpenUI between 40 and 44 by 30 seconds. The added A2UI reply took 70.53 seconds to generate.

<details>
<summary>Show passing calculators over the first 100 seconds</summary>

![41 Daero and 40 OpenUI calculators passed by 30 seconds. The first json-render and A2UI passes came later.](docs/media/daero-first-edit-en.svg)

</details>

**Daero program met the prespecified criteria against json-render and A2UI Lit** on this task. The one-case lead over OpenUI Lang was inconclusive. Daero outline was secondary. These findings apply to the tested calculator prompts and integrations.

On **33/48** requests, Daero program’s first correct edit took less time than OpenUI took to finish generating its reply. The reverse held on **7 to 9**. These [post hoc bounds](research/comparison/latency/README.md#english) rely on waiting for the entire reply before rendering. A separate [arithmetic check](research/comparison/equivalence/README.md#english) found **46/48 equivalent formulas for each** when the four replies were included.

The published and wording-tuned 228K Flow predictors each passed **0/48** directly without Qwen. No setup produced a passing calculator within one second.

On [24 new three-input tasks](research/comparison/transfer/README.md#english), naming fields only once cut median generation from 22.06 s for program to 13.60 s for compact. Final passes fell from 17 to 12, so the default format is unchanged.

[Findings and limitations](research/comparison/six/README.md#english) · [Full results](research/comparison/six/TABLES.md) · [Raw replies and browser replays](research/results/comparison/six) · [Reproduce](research/comparison/six/REPRODUCE.md)

Run `python3 research/verify_benchmarks.py --only comparison` at the repository root to check the published tables and the data in the offline viewer. This needs Python 3.12 and Node 24. No model download is required.

<details>
<summary>Show the original five-prompt pilot</summary>

With the browser planner disabled, a local **Qwen3-4B-Instruct-2507 (Q4_K_M)** generated five output formats for the same five Korean calculator prompts. We exercised each of the 25 outputs in its own runtime. The timing columns measure **model generation**.

| Format | Ordered | By label | Also initial + single edits | Median first chunk | Median completion | Median tokens |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| Daero outline | 3/5 | 4/5 | 4/5 | 3.32 s | 16.97 s | 25 |
| Daero program | 4/5 | 5/5 | 5/5 | 3.65 s | 21.75 s | 41 |
| OpenUI Lang | 4/5 | 5/5 | 5/5 | 3.35 s | 23.41 s | 48 |
| json-render | 2/5 | 3/5 | 3/5 | 3.04 s | 60.40 s | 124 |
| A2UI · Lit | 3/5 | 4/5 | 4/5 | 4.21 s | 92.31 s | 166 |

The checks cover requested input order, matching fields by label, and behavior at default values and after individual edits. This is a small, single-machine study. [Protocol and raw outputs](research/comparison/FIVE.md) · [Render and interaction timings](docs/comparison.md) · [All experiments](docs/research-guide.md)

</details>

### Task-specific model research

The [relations lab](research/relations/README.md#english) ranks up to four typed plans with a 99,496-parameter model. It solved **2 of 32 open-ended requests** written after the freeze. Both used previously trained computations. In 23 cases the direct path produced no candidate. The [first-pass comparison](research/relations/field/TABLES.md) includes incorrect apps and declines. The record-specific study below used a different task set.

**Try the [Records lab](demo/Daero-records-lab.zip?raw=true).** Unzip it and open the HTML file. Change the reading-time cutoff from 20 to 25 minutes, then try your own Korean request. The model runs locally and can export a standalone app. Switch to **Compare trials** to inspect the original programs, including failures.

On 64 fresh Korean recording requests, the [position model](research/scale/local/README.md#english) passed **28/64** versus **9/64** for the released 228K Flow Transformer. It learned where a request signals a statistic or grouping, and uses a fixed record grammar. Its warm median from text to a program or decline was **0.866 ms** versus **2.995 ms**. It still made 18 wrong apps, declined 18 supported goals and produced apps for four of 16 unsupported requests. This specialist is experimental. The [browser timings](research/scale/local/INTERACTION.md) cover four working demos. The calculator comparison above uses a different model and task.

A [post hoc check for training overlap](research/scale/novelty/README.md#english) found 24 tasks spanning six structures with no matches on any of five criteria. Flow passed four tasks and the specialist passed 11. Ten of its 11 passes involved a maximum and an inclusive cutoff.

[All 80 cases](research/scale/local/TABLES.md) · [Reproduce](research/scale/local/REPRODUCE.md) · [Sentence classification](research/scale/factors/README.md#english) · [Flow graph selection](research/scale/projection/README.md#english)

In a [separate 64-goal width study](research/scale/width/README.md#english), 228K and 2M Transformers trained on the same 300,000 rows passed 5 and 11 requests. The released Flow model, trained differently, passed 18.

[**Flow research** · 228,428 parameters, blind results and offline demo](research/flow/README.md#english) · [Wiring](research/wiring/README.md#english) · [Graph](research/decomposition/README.md#english) · [Transformer](research/transformer/README.md) · [GRU](research/tiny/README.md)

[300K training data and CPU experiments](research/scale/README.md) · [Kaggle GPU checks](research/scale/gpu/README.md) · [Continue the research · data and GPU experiments (Korean)](research/flow/NEXT.ko.md)

## Contributing

Found a wrong result? [Open an issue](https://github.com/goonbamm/Daero/issues) with the request, the action you took, what you expected and what happened. Please remove personal data. [Contribution guide](CONTRIBUTING.md) · [MIT license](LICENSE)
