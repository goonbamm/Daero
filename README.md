# Genlet · realtime-genapp

[한국어](README.ko.md) · [Download the demo](https://github.com/goonbamm/realtime-genapp/raw/refs/heads/main/demo/Genlet.zip) · [Language](docs/program.md) · [SDK](docs/sdk.md) · [Experiments](research/generation/README.md) · [MIT](LICENSE)

**Describe how something changes. Start using it while you keep talking.** Genlet turns speech transcripts, text and input-output examples into interactive programs. It creates variables, formulas, guards, actions and drawings in a browser. Take the resulting app with you as one HTML file.

> Press Pulse to change spark from 1 to 3, 3 to 7, 7 to 15

From these transitions Genlet proposes `spark * 2 + 1`. Press **Pulse** four times. You should see 31, a value you never supplied. Continue with a second request.

> Press Cool to subtract 4 from spark. When spark is at least 20 show Hot

The new button starts from the current state. Press it three times and the warning disappears at 19. Treat the inferred formula as a hypothesis. Check it on an example you held back.

![A browser builds this behavior from examples in Korean and keeps the value 31 when a cooling rule is added](docs/media/generation.gif)

*Real browser actions paced for reading. See the [timing data](research/results/program-browser.json) for latency.*

## Run it

[Download Genlet.zip](https://github.com/goonbamm/realtime-genapp/raw/refs/heads/main/demo/Genlet.zip), extract it and open `Genlet.html`. The compiler, interpreter, exporter and speech replay lab work offline. To use the microphone, your browser may require a local web server. For source checkout use Node.js 22 or newer. The default demo needs no npm install or API key.

```sh
git clone https://github.com/goonbamm/realtime-genapp.git
cd realtime-genapp
npm start
```

Open [the playground](http://127.0.0.1:3000). The interface is in Korean. Switch the speech selector to **English** if needed. Type to preview, Enter to commit, Shift+Enter for a newline or Escape to cancel. For a fresh app, start with a title and a colon.

| Try this | Check the behavior |
| --- | --- |
| `Glass: Start with 26 sand and zero beads. Press Melt to spend 4 sand and add 2 to beads. Show Revenue = beads * 7` | Press twice. You have 18 sand and revenue of 28. |
| `Mirror: Click the canvas to set east and north. Draw a blue circle at east north with radius 6. Draw a red circle at 100-east north with radius 3` | Tap to move two reflected points. Try changing the expression. |
| `Swatches: Enter red and blue. Show gap as the difference of red and blue` | Both inputs change the result. |
| `Signal: Press Next to change stateName from idle to armed, armed to active, active to idle` | Three presses take you back to idle. |
| `Press Hop to change east and north from 2 and 3 to 3 and 5 to 5 and 8 to 8 and 13 to 13 and 21` | Set east to 7 and north to 19. Hop now gives 19 and 26, then 26 and 45. |
| `Cables: 5 by 5 grid. Toggle diagonals on click` | Press the center. Nine cells change together. |

Use **규칙** to inspect the generated rules, change them and try the revision in an isolated preview. Choose **앱에 적용** to apply it. **명세 → HTML 저장** downloads the app with its initial values. The export omits data entered into the running app.

Genlet has a small Korean and English compiler, an arithmetic search over examples, a transition-table compiler and an optional [streaming model adapter](docs/model.md). If you describe something outside the local language, a model can attempt a new program. The offline download contains no model. See the [language and limits](docs/program.md).

## Can it stay fast for a new app?

We checked the old release and new compiler in the same warm Chromium process. The clock starts at a text input event. The program tests change names, numbers and expressions within supported sentence patterns. Each test changes a value or presses a control, then checks a result.

| Condition | Trials | Median to enabled control | p95 | Median to second animation frame |
| --- | ---: | ---: | ---: | ---: |
| v0.2 catalog | 140 | 5.4 ms | 8.8 ms | 33.1 ms |
| Current catalog | 140 | 5.3 ms | 9.4 ms | 33.2 ms |
| Newly compiled programs | 140 | 7.0 ms | 14.6 ms | 32.5 ms |

**140/140 generated programs** passed the interaction check. This is a small synthetic timing study. It excludes page load, speech recognition and inference. The first request in a cold tab can take longer.

We also sampled **120 unknown systems of two or three simultaneous updates** with random coefficients. We showed only a short sequence of values. Genlet inferred 107, each correct on two new starting states, at a median 7.6 ms to an enabled button. It deferred 13. In a separate simulation, asking for one or two more transitions recovered those 13. All were generated from affine functions. [Details](research/generation/README.md#coupled-updates)

For **20 free-form requests** outside the local grammar, a grammar-guided 4B CPU model produced 16 runnable programs and **9 passed behavioral probes**. Median first control was 13.0 s among the 19 streams that had one. Median completion was 41.3 s. In a separate test of explicit instructions using 16 synthetic speech clips, 13 browser interactions were correct, one was wrong and two were declined. These experiments do not establish accuracy for arbitrary apps or human speech.

[Methods, attempts and failure cases](research/generation/README.md) · [Korean research notes](docs/generation.md)

**[Try the experiments offline](https://github.com/goonbamm/realtime-genapp/raw/refs/heads/main/demo/Genlet-study.zip).** Extract the ZIP and open `Genlet-study.html` or build it with `npm ci` and `npm run study`. The reader shows each recorded draft, the model's raw output and the last valid program. You can interact with the result, including programs that failed a test. These recordings belong only to the reader.

## More ways to use Genlet

The original seven tools remain available under **기본 도구**. Try `10 minute timer and a notepad`, start the timer, write a note and request `add a checklist`. [The replay lab](http://127.0.0.1:3000/#lab) compares intermediate recognition events with waiting for the final transcript.

<details>
<summary>Built-in tools and custom Markdown recipes</summary>

### Compose an app

| Request | What it builds |
| --- | --- |
| `독서 모드` or `reading mode` | A 20-minute timer and a notepad. Try `read for 45 minutes` to set a different duration |
| `여행 가계부` or `travel budget` | A [trip ledger](docs/media/ledger.jpg) with a live total shared by a bill splitter. Try `travel budget for six people` |
| `주문 계산기: 단가 4500원 × 수량 12개 - 쿠폰 500원` | Three editable numbers and a computed order total |
| `Cost calculator: Price 45 * Qty 3 * (1 - Discount 10%)` | An editable calculator with operator precedence and percentages |
| `Run tracker: Date, Route, Distance(km), Time(min)` | A custom form and table with numeric column totals |
| `장보기 체크리스트: 우유, 달걀, 빵` | A checklist with three initial items |
| `counter for eight glasses of water` | A goal and progress counter |

### Teach the playground a phrase

1. Commit `10 minute timer and notes` and open **명세 → 레시피 만들기**.
2. Replace the selected recipe name with `retro for {minutes} minutes`. Keep the two hash marks at the start. Press **이 탭에 적용**.
3. Enter `retro for 35 minutes`. Change 35 to 15. The timer duration comes from the phrase. The notes stay editable.

Personal recipes last until you close or refresh the tab. **가이드 → 내 레시피 편집** lets you copy the Markdown, paste other recipes or clear them. Adding a name does not upload your recipes. See [model privacy](SECURITY.md) before enabling inference.

</details>

## Embed it

Install from GitHub in a project that supports ES modules and CSS imports.

```sh
npm install github:goonbamm/realtime-genapp
```

```js
import { mount } from 'realtime-genapp/browser'
import 'realtime-genapp/widgets.css'

const { session, destroy } = mount(document.querySelector('#app'), { language: 'en' })
const turn = session.begin()
turn.preview('ten minutes')                 // wait for evidence
turn.preview('ten minute timer')            // render a working control
turn.commit('ten minute timer and notes')   // preserve the timer, add a notepad
// Call destroy() when unmounting.
```

Use `createSession` from `realtime-genapp` for a [headless integration](examples/headless.js). Supply full replacement hypotheses, including corrections. Callbacks from superseded turns return `null`. The [SDK guide](docs/sdk.md) covers streaming, custom planners, the record grammar and the state boundary.

<details>
<summary>Earlier experiments with the seven tools</summary>

![Synthetic speech replay from the original lab](docs/media/replay.gif)

**Measuring actual audio processing changes the answer.** We fed 52 synthetic utterances through a Chromium MediaStream, a local Vosk recognizer and the UI. Of 40 app requests the final result was exact for 29, wrong for two timer settings and declined for nine. All 12 distractors were declined. The first requested change was ready before final recognition on all 29 successes, with a **median lead of 837 ms**. Only eight were ready before speech ended.

In five separate, illustrative trials Playwright actually clicked a generated control before the final recognition callback. All five actions survived the update. The larger sample measured enabled controls. Neither experiment used human microphone recordings. [Raw timing and reproduction](research/voice/README.md).

### How much earlier could a preview appear on the audio timeline?

We decoded the same 52 utterances offline and replayed each transcript under four policies using timestamps from the audio. All four policies solved 31 of 40 requests, declined nine and rejected all 12 distractors. Applying a few intent and argument checks before displaying a guess cut total incorrect preview exposure from **11.76 to 6.00 seconds**. Immediate display and intent checks each produced 22 stable previews before speech ended.

| Preview policy | Correct before speech ended, out of 40 requests | Traces with incorrect previews, out of 52 | Median lead over waiting for the final transcript¹ |
| --- | ---: | ---: | ---: |
| Final only | 0 | 0 | 0 ms |
| Every recognized guess | 22 | 11 | 1,440 ms |
| Two distinct agreeing guesses | 12 | 8 | 720 ms |
| Intent and argument checks | 22 | 6 | 1,243 ms |

¹ Among the 31 final exact matches. A lead uses audio timeline timestamps. It excludes device computation and screen painting. The first correct changed control must stay correct through the end. Nine missed requests remain in the table denominator. We refined number parsing after inspecting failures. These are small synthetic experiments, with no human speech or user study. [Methods, raw traces and limitations](research/README.md).

### Is a shorter language enough?

Across 24 reference apps the compact representation reduced o200k_base output tokens from 482 to 302. In [104 local model trials](research/model/README.md), Qwen3 0.6B on CPU matched only 5/26 targets as objects and 4/26 as tuples. Reusing the fixed system prefix reduced median time to first text for objects from 11.79 s to 1.64 s in this environment. The exact-match counts stayed the same. That is why Genlet's default path uses local rules, with optional model streaming for experimentation.

</details>

## Develop and verify

```sh
npm test                     # Node tests only
npm ci
npx playwright install chromium
npm run check                # tests, types, fixtures, replay, token counts, build, browser checks
npm run report               # inspect recorded browser and local model results
npm run bench                # DOM and animation-frame timing, no speech or inference
npm run bench:program        # generated programs with action checks
npm run bench:dynamics       # new simultaneous updates from observations
npm run build                # portable playground at dist/index.html
npm run study                # standalone reader for recorded generation trials
npm run check:demo           # verify the GitHub ZIP with Python 3
```

You can set `CHROMIUM_PATH` to an installed Chromium binary. Run `npm run recipes` after changing [recipes.md](recipes.md). No hosted model is used by the test suite.

## Boundaries

- Programs run in a bounded interpreter with no JavaScript evaluation. A surface may contain a program and one of each of the seven built-in tools. The compiler can miss or misread a request.
- Microphone input depends on browser support and permissions. A browser may send audio to its recognition provider. Text and the replay lab work without speech services. For on-device speech, see the [local Vosk adapter](examples/voice/README.md).
- [Optional models](docs/model.md) run on the configured server or via a Chat Completions endpoint. The server-side GGUF worker receives unrecognized submitted prompts automatically. Early speech prefill is opt-in. The API provider receives a prompt only on an explicit AI request. Editing can include the previous program definition and its initial values.
- The demo keeps data in the tab. Refreshing clears live inputs. Bookmarks and exported files carry the initial specification and can expose its values. Use synthetic examples when reporting issues.
- The viewer has no external action primitives. See [security notes](SECURITY.md) and [how to contribute](CONTRIBUTING.md).
