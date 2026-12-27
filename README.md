# Genlet · realtime-genapp

[한국어](README.ko.md) · [SDK](docs/sdk.md) · [Experiments](research/README.md) · [Recipes](recipes.md) · [MIT](LICENSE)

**Start using a small app while you are still describing it.** Genlet turns revisable text or speech transcripts into working browser controls. Start a timer, keep talking, and add a checklist without restarting the clock.

The core is plain JavaScript with TypeScript declarations, no runtime dependencies and no API key requirement. The playground speaks Korean and the planner recognizes a bounded set of Korean and English requests. It can compose seven kinds of controls, including tables and arithmetic calculators with user-defined fields.

![Replay of synthetic Korean speech. The first timer is usable at 1.84 s, before the final transcript at 4.96 s.](docs/media/replay.gif)

*One synthetic speech trace in the replay lab. The left side uses partial transcripts. The right side waits for final recognition.*

## Try it

**[Download the standalone demo](https://github.com/goonbamm/realtime-genapp/raw/refs/heads/main/demo/Genlet.zip)**. Extract the ZIP and open `Genlet.html` in a modern browser. Text, the lab and the HTML exporter work offline. Microphone access depends on your browser and may require localhost.

To run the source, use Node.js 22 or newer.

```sh
git clone https://github.com/goonbamm/realtime-genapp.git
cd realtime-genapp
npm start
```

Open [the playground](http://127.0.0.1:3000) or go straight to the [speech replay lab](http://127.0.0.1:3000/#lab). No npm install is needed to run the source demo.

1. Enter `10 minute timer and a notepad`. Watch the UI appear as you type. Press Enter and start the clock.
2. Type a note. Ask for `add a checklist`. Press Enter. The running timer and note stay in place.
3. Try `remove timer` and press Escape before committing. Your last committed composition returns.
4. Open **명세 → HTML 저장** to take the current app with you. The file includes the initial specification, styles and controls. It excludes data entered into the controls. Its viewer works offline.

The lab replays timestamped recognition events from **machine-generated speech** without playing audio or requiring a microphone. Move the slider, compare policies and click the controls during playback. The fifth example shows a recognition failure. **음성 시각** and **브라우저 실측** switch between two recordings of the same 52 cases. You can inspect recognition mistakes, edits and negated requests.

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

Personal recipes last until you close or refresh the tab. **가이드 → 내 레시피 편집** lets you copy the Markdown, paste other recipes or clear them. Adding a name does not upload your recipes. The regular model button, if enabled and pressed, still sends your current request and prior app definition.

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

## What did we learn?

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

## Develop and verify

```sh
npm test                     # Node tests only
npm ci
npx playwright install chromium
npm run check                # tests, types, fixtures, replay, token counts, build, browser checks
npm run report               # inspect recorded browser and local model results
npm run bench                # DOM and animation-frame timing, no speech or inference
npm run build                # portable playground at dist/index.html
npm run check:demo           # verify the GitHub ZIP with Python 3
```

You can set `CHROMIUM_PATH` to an installed Chromium binary. Run `npm run recipes` after changing [recipes.md](recipes.md). No hosted model is used by the test suite.

## Boundaries

- Local planning uses rules and precompiled recipes. It does not generate arbitrary code or support all natural language. Each tool type can occur once in a composition.
- Microphone input depends on browser support and permissions. A browser may send audio to its recognition provider. Text and the replay lab work without speech services. For on-device speech, see the [local Vosk adapter](examples/voice/README.md).
- [Optional model mode](docs/model.md) streams validated records from a Chat Completions endpoint after explicit submission. It sends the prompt and previous specification, including initial list labels. No API key reaches the browser.
- The demo keeps data in the tab. Refreshing clears live inputs. Bookmarks and exported files carry the initial specification and can expose its values. Use synthetic examples when reporting issues.
- The viewer has no external action primitives. See [security notes](SECURITY.md) and [how to contribute](CONTRIBUTING.md).
