# Daero

**Describe a goal by voice or text. Daero builds a small, interactive app in your browser as the words come in.**

[**Try Daero ↗**](https://goonbamm.github.io/realtime-genapp/) · [Inspect a generated app](https://goonbamm.github.io/realtime-genapp/#process) · [Speech replay](https://goonbamm.github.io/realtime-genapp/#listen) · [Offline ZIP](demo/Daero.zip?raw=true) · [SDK](docs/sdk.md) · [한국어](README.ko.md)

[![Daero turns a 90-day bike savings goal into a tracker. A deposit of ₩90,000 brings progress to 20% and leaves ₩360,000 to save.](docs/media/daero.png)](https://goonbamm.github.io/realtime-genapp/)

## Try it in 30 seconds

The [playground](https://goonbamm.github.io/realtime-genapp/) opens with the Korean equivalent of “I want to save ₩450,000 for a bike in 90 days.” Daero extracts the target and deadline, adds a deposit button and calculates how much you need to save each day.

1. Change **금액** (amount) to `90000` and press **저축** (save). Progress reaches 20% and the daily target drops from ₩5,000 to **₩4,000**.
2. Open **생성 과정** (how it was built) to inspect the fields and formulas. Switch back to **실행 화면** (live app). Your deposit is still there.
3. Choose **명세 → HTML 저장** to keep a standalone copy. The file contains the program and its defaults. Entries stay in the current tab and disappear on reload.

Daero takes its name from the Korean phrase *말하는 대로*, “as you say it.” The interface is in Korean and the planner also understands some English requests. Text works without an account or API key, including in the [offline build](demo/README.md). Live dictation may send audio to your browser’s speech provider. [Privacy and security](SECURITY.md)

## How a sentence becomes an app

[Open the glassware example](https://goonbamm.github.io/realtime-genapp/#process). The request translates to “For glass cups only, show the average thickness and maximum weight by maker.” Each phrase changes what the app does.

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

[Run the example](https://goonbamm.github.io/realtime-genapp/#glass) and press **추가** (add) for each row.

| 제작자 · Maker | 두께 · Thickness | 무게 · Weight | 재질 · Material |
| --- | ---: | ---: | --- |
| 하린 | 3 | 240 | 유리 |
| 도윤 | 6 | 280 | 도자기 |
| 하린 | 2 | 215 | 유리 |

The glass filter returns **하린, 2.5, 240**. Change **일치 재질** to `도자기` (ceramic) and the table shows **도윤, 6, 280**. The same program recomputes over the same three entries without calling a model again.

## Run from source

Node.js 22 or newer is enough to run the [walkthrough](examples/trace.mjs) and the demo server.

```sh
git clone https://github.com/goonbamm/realtime-genapp.git
cd realtime-genapp
node examples/trace.mjs
npm start
```

The script prints both outlines and verifies the results for glass and ceramic. Open [localhost](http://127.0.0.1:3000) to try your own request. [Tests and setup](CONTRIBUTING.md) · [Deploy to GitHub Pages](docs/pages.md) · [Optional models](docs/model.md)

## Embed Daero

Run `npm install github:goonbamm/realtime-genapp` in a project that supports ES modules and CSS imports. Add `<div id="app"></div>` to your page. The following example uses the playground’s planner to answer this question.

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

Add two amber samples with depth and diameter pairs of `(10, 8)` and `(20, 9)`. Only the second diameter exceeds 8, so the answer is **20**. Lower the threshold to 7 and the answer becomes **15**. Call `app.destroy()` when unmounting. The repository and package retain the identifier `realtime-genapp` for [compatibility](docs/sdk.md).

## What works today

Daero is a research project for small apps such as trackers, calculators and record books. It can miss conditions or infer the wrong calculation even when the screen appears quickly. General app generation and access to external services remain outside its reliable scope.

In a [first-exposure evaluation](research/unseen/README.md), independent AI authors wrote 72 Korean requests after the implementations were frozen. These are first-try results for those builds. Frame time runs from text input to the second animation frame and includes incorrect apps.

| Request family | Passed, baseline → candidate | Median frame time | p95 |
| --- | ---: | ---: | ---: |
| Conditional records | 0/40 → 11/40 | 29.6 ms | 65.8 ms |
| Grouped analysis | 0/20 → 1/20 | 28.8 ms | 49.5 ms |
| Open-ended goals | 0/12 → 0/12 | Unmeasured | Unmeasured |

A [separate speech experiment](research/conversation/RESULTS.md) tested whether the first correct action worked within 250 ms of speech ending. Using interim recognition passed 6 of 40 synthetic utterances. The baseline passed 2 of 40.

### Open-source comparison

With the browser planner disabled, a local Qwen3 4B generated five output formats for the same five Korean calculator prompts. We exercised each of the 25 outputs in its own runtime. The timing columns measure **model generation**.

| Format | Ordered | By label | Also initial + single edits | Median first chunk | Median completion | Median tokens |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| Daero outline | 3/5 | 4/5 | 4/5 | 3.32 s | 16.97 s | 25 |
| Daero program | 4/5 | 5/5 | 5/5 | 3.65 s | 21.75 s | 41 |
| OpenUI Lang | 4/5 | 5/5 | 5/5 | 3.35 s | 23.41 s | 48 |
| json-render | 2/5 | 3/5 | 3/5 | 3.04 s | 60.40 s | 124 |
| A2UI · Lit | 3/5 | 4/5 | 4/5 | 4.21 s | 92.31 s | 166 |

The checks cover requested input order, matching fields by label, and behavior at default values and after individual edits. This is a small, single-machine study. [Protocol and raw outputs](research/comparison/FIVE.md) · [Render and interaction timings](docs/comparison.md) · [All experiments](docs/research-guide.md)

## Contributing

Found a wrong result? [Open an issue](https://github.com/goonbamm/realtime-genapp/issues) with the request, the action you took, what you expected and what happened. Please remove personal data. [Contribution guide](CONTRIBUTING.md) · [MIT license](LICENSE)
