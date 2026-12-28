# Daero SDK

Daero runs in the browser or in Node.js. It ships as ES modules with TypeScript declarations and no runtime dependencies. The [package name](daero.md#기존-프로젝트에서-쓰기) remains `realtime-genapp` for compatibility.

```sh
npm install "github:goonbamm/realtime-genapp"
```

To pin a build, append `#` and a full Git commit ID to the repository name.

| Entry point | Use it to |
| --- | --- |
| `realtime-genapp/intent` | Interpret a request with the demo planner. |
| `realtime-genapp` | Manage a session, compile an outline or run a program without a DOM. |
| `realtime-genapp/browser` | Mount a session and render live controls in a DOM container. |
| `realtime-genapp/widgets.css` | Apply the shared widget styles to a browser integration. |

## The demo planner

`createIntentPlanner(markdown?)` runs locally. For Korean record and grouping requests, two small models and grammar rules identify how words in the request relate to each other. In the example below the user wants the mean thickness and maximum weight of glass cups for each maker.

```js
import { createSession } from 'realtime-genapp'
import { createIntentPlanner } from 'realtime-genapp/intent'

const turn = createSession(createIntentPlanner()).begin()
const draft = '재질이 유리인 컵만 제작자별로 두께 평균'
const preview = turn.preview(draft)
const result = turn.commit(draft + '이랑 무게 최댓값을 보고 싶어')
console.log(preview?.design?.outline)
console.log(result?.design?.outline)
```

Each call receives the complete transcript so far. The draft already has the material filter, the maker field and the first measure. The final [outline](outline.md) introduces a numeric weight field and a maximum.

```text
제작자 두께# 무게# 재질 | by 제작자 | mean 두께 | max 무게 | where 재질 = 일치_재질 유리
```

The compiler checks the field types and generates a [program](program.md) with an add action, row storage and an editable filter. It selects rows before grouping them, even though the `where` clause appears last. The renderer supplies the [form and results table](media/composition.png). Changing the material recomputes both statistics from the same rows.

In the demo, enter the request and open **생성 과정** (generation steps). Expand **설계 명세 보기** for the outline or **실행 코드 보기** for the compiled program. The inspector shows the initial program configuration. Switch back to **실행 화면** to work with your live data.

Run `node examples/trace.mjs` in a checkout to [inspect both outlines and test the results](../examples/trace.mjs). Review the fields, comparison signs and calculations before relying on a proposal. The planner runs synchronously without network inference, and many unfamiliar requests still fail. See the [first-exposure evaluation](../research/unseen/README.md).

## Record books

The `realtime-genapp/records` entry adds Korean and English data-entry questions to the quantity-aware catalog. The regular `createPlanner()` and `createQuantityPlanner()` stay available without the record models. For a dedicated input, `designRecords(text)` returns a frozen `RecordDesign` or `null`. The optional Markdown catalog, session and browser mount use the same interfaces as the other planners.

```js
import {createMachine, createSession} from 'realtime-genapp'
import {createRecordPlanner, designRecords} from 'realtime-genapp/records'

const request = 'What is the average depth where coating is amber and diameter is greater than 8?'
const session = createSession(createRecordPlanner())
const state = session.begin().commit(request)
const book = designRecords(request)
if (book && state.design?.source === book.source) {
  console.log(book.query) // mean depth, coating = amber, diameter > 8
  const m = createMachine(book.source)
  for (const [depth, diameter] of [[10, 8], [20, 9]]) {
    m.set('Row_depth', depth)
    m.set('Row_coating', 'amber')
    m.set('Row_diameter', diameter)
    m.press('Add')
  }
  const result = () => m.view.find(v => v.kind === 'show').value
  console.log(result()) // 20
  m.set('Above_diameter', 7)
  console.log(result()) // 15
}
```

For Korean requests, pass `{ infer: true }` to `designRecords` or as the second argument to `createRecordPlanner` to infer some unnamed attributes. The default is off in the SDK. For example, `designRecords('비 오는 날에 내가 평균 몇 걸음이나 걸었을까?', { infer: true })` suggests the mean of 걸음 수 filtered by 날씨 = 비. Display the optional read-only `interpretation` lines alongside the initial filters. These describe how the original sentence was interpreted. Edits affect the live inputs only. A short set of language rules supplies candidate properties and measurement units to the existing parser. Unit annotations do not convert values. Other wording, negation and omitted context can lead to incomplete or incorrect books.

`query` describes initial conditions only. A count uses a null target. Each of one to three distinct filters has a column, a comparison and a string literal. Numeric literals become editable numbers. The filter and new row share initial values but can be edited independently. The score is a decoding heuristic. Verify the proposed labels, operations and boundaries, especially for spoken names. The model cannot fetch data. Each independent request starts a new, empty book with room for 100 records. When you render it, let the user see and change the filters. Do not persist a generated program without considering that its field names and defaults can contain user data.

The English models use [WikiSQL](https://github.com/salesforce/WikiSQL) under the included BSD 3-Clause notice. The Korean model uses generated training sentences. See [training and integration measurements](../research/conversation/README.md). The record module adds 205,737 bytes of weights before base64 and bundling. Weights are unpacked once per language.

## Optional Korean word problems

The main demo includes quantity planning through its record planner. In a library project, use the extra import to add it to a session or a browser mount. It accepts the same optional Markdown catalog as `createPlanner()`. The standard entry point keeps its original planning behavior. Loading the extra module includes the 58,392-byte learned model.

```js
import { createMachine, createSession } from 'realtime-genapp'
import { createQuantityPlanner, designQuantities } from 'realtime-genapp/quantities'

const planner = createQuantityPlanner()
const session = createSession(planner)
const text = '공방에서 컵을 8개씩 넣어 6상자 포장했어요. 그중 5개가 깨졌다면 온전한 컵은 몇 개일까요?'
const result = session.begin().commit(text)
if (result.design?.isolated) {
  const machine = createMachine(result.design.source)
  const answer = () => machine.view.find(part => part.kind === 'show').value
  console.log(answer()) // 43
  machine.set('B_상자', 7)
  console.log(answer()) // 51
}

// Direct inference skips the catalog. It can decline unsupported requests.
const proposal = designQuantities(text)
```

For a rendered app, use `mount(surface, createQuantityPlanner())` from `realtime-genapp/browser`. Fields A–F correspond to the spoken quantities in order. Choosing another formula preserves their current values. `GoalDesign.isolated` asks the renderer to separate a fresh request from earlier calculations even when they share the same fields. A revision in the same turn still carries matching edits. A saved JSON spec contains only the resulting bounded program. A bare renderer receiving that JSON has no turn or proposal metadata.

The numerical model is trained on Korean DMath arithmetic stories under the [authors' MIT license](https://github.com/JiwooKimAR/dmath). Its search uses two to six positive integers (up to 99,999), one use per input and binary arithmetic. The score measures the relative weight of the top tree in the search beam. A deterministic whole-group rule uses 1 for an explicit capacity match. Neither score measures the probability of a correct answer. A quantity can be misread, a needed constant can be absent and all three formulas can be wrong. Check the displayed formula. The generated app runs locally without executing the spoken text.

## Design from a goal

```js
import { designGoal, createMachine, createSession } from 'realtime-genapp'

const goal = designGoal('I want to finish a 360 page novel in 12 days.')
if (goal) {
  console.log(goal.features, goal.examples)
  const app = createMachine(goal.source)
  console.log(app.view)
}

const turn = createSession().begin()
turn.preview('우리 집 설거지 당번을')
const snapshot = turn.commit('우리 집 설거지 당번을 공평하게 정하고 싶어.')
console.log(snapshot.design?.source)
```

`designGoal(text)` is local, synchronous and headless. Supply a complete Korean or English hypothesis of at most 320 UTF-16 code units. The function returns a frozen `GoalDesign` or `null`. It is a proposal. Verify the resulting behavior before relying on it.

| Field | Meaning |
| --- | --- |
| `source` | Validated program source that can run in `createMachine` |
| `outline` | Optional, compact data and operations before compilation |
| `caption` | Optional, shorter display title, independent of the source title |
| `features` | Internal semantic evidence used in proposing the app. Names may change between releases. |
| `examples` | Identifiers of numeric fields filled with editable sample values. Other assumptions can exist in the rules. |
| `score` | A ranking signal that can exceed one. It has no probability interpretation. |

Use `plan` for normal dispatch, including recipes, the original tools and explicit behavior. It wraps a proposal in an ordinary `program` spec. Its in-memory metadata flows into `snapshot.design` in a session. It is absent after serialization. For user-authored, legacy or external programs that property is `null`. To use a different planner pass `planner`, `interimPlanner` and `guard` to the session.

A renderer or machine can receive `{sameTurn:true}` in the optional last argument of `render(specs, committed, options)` or `machine.fork(source, options)`. Set this only for revisions of the same provisional proposal. It permits a new title and additional numeric fields when existing declarations and event schemas are compatible. Changed proposed defaults, incompatible inputs or schema changes may reset state. Use `mount` to manage this automatically. Never share one renderer across users. See [methods and limits](../research/goals/README.md).

Pass `{sameTurn:true, turn:snapshot}` to a custom renderer on revisions, including the final revision. A fresh turn needs a unique `id`. Always send cancellation and commit events. This lets the renderer recover up to four edited drafts if an identical program body briefly disappears during one utterance. For generated comparisons, changing the sort direction keeps the same draft. `mount` already sends these events.

`createRenderer` exposes `hasEditedDraft()`. It reports whether a provisional program has undoable changes or the renderer retains an edited draft from this turn, even while hidden. Check it before applying an optional correction that could replace a measurement name. This signal does not guarantee that a later recognition event preserves the changes.

### Generate and revise a data app

The Korean planner can propose a schema and a query from a situation. Its new analysis covers up to 200 UTF-16 code units inside the existing planner. A proposal can also use an earlier language path. Only some proposals have an `outline`.

```js
import { compileOutline, createMachine, createSession } from 'realtime-genapp'

const session = createSession()
const a = session.begin().commit('냉장고에 있는 음식들이 자꾸 상해서 버리게 돼.')
if (a.design?.outline) {
  const app = createMachine(a.design.source)
  app.set('식재료', '두부')
  app.set('소비기한', '2031-05-06')
  app.press('추가')
  const b = session.begin().commit('내림차순으로 바꿔 줘')
  if (b.design?.outline) {
    const revised = app.fork(b.design.source)
    console.log(revised.view.filter(p => p.kind === 'list'))
  }
}

// Or use a different planner to decide which data and operations are needed.
const source = compileOutline('Plot Date@ Weight# | unique Plot Date | by Plot | mean Weight | desc Weight', 'Plots')
if (source) console.log(createMachine(source).view)
```

`compileOutline(text, title?)` returns ordinary source or `null`. The compiler creates an app with its own fields, actions and derived views. The UI for generated actions and messages currently uses Korean. See the [outline grammar](outline.md) for types, limits and compatibility rules. Calendar and clock inputs appear in `machine.view` as `kind: 'text'` with an optional `format` of `'date'` or `'time'`. The browser renders native controls. The machine accepts ISO calendar dates, 24-hour clock times and the empty string.

A compatible change of a single sort or reduction can keep entered data. Pass the actual preceding spec array to `plan(text, previous)` or use one session. JSON serialization loses the proposal metadata used to recognize conversational edits. Changing a declaration, write or constraint may create a different app. The history, app source and exported HTML do not store the user's live records.

### Infer the fields from a question

```js
import { createMachine, plan } from 'realtime-genapp'

const [spec] = plan('Which cafe has the shortest average wait time?')
const visits = createMachine(spec.source)
for (const [name, time] of [['A',12],['B',15],['A',20]]) {
  visits.set('Cafe', name)
  visits.set('Wait_time', time)
  visits.press('Record')
}
const table = visits.view.find(v => v.kind === 'table')
console.log(table.headers, table.value) // B, 1, 15 then A, 2, 16
```

Use `view` to discover field names, types and action IDs for arbitrary input. The table is a [program view](program.md#from-a-question-to-a-table). Names come from the question. A different phrasing can produce other fields or no proposal. Empty records are normal until a user supplies observations.

### Start entering data during a question

A Korean ranking question can name its fields before its direction is known. The guarded preview can display both extremes. Once a later adjective supplies the order, the observation schema is unchanged. Use the session's full replacement hypotheses and the same mounted renderer for the whole turn.

```js
import { createMachine, createSession } from 'realtime-genapp'

const pending = createSession().begin()
const start = '어느 구역의 평균 온도가'
const first = pending.preview(start)
const m = createMachine(first.design.source)
m.set('구역', 'A')
m.set('온도', 18)
m.press('기록')
const final = pending.commit(start + ' 가장 높을까?')
const ranked = m.fork(final.design.source, { sameTurn:true })
console.log(ranked.view.find(v => v.kind === 'table').value) // [['A',1,18]]
```

An incomplete app can disappear on a correction. Check `phase` and `design` in a free-form session. A recognizer can also stop at “가장” or “제일”. When the fields are clear, the app can keep both results visible. The user interface marks the missing direction. A partial result never licenses an external action.

## Generate behavior

```js
import { anticipate, synthesize, inferRule, createMachine, isProgram } from 'realtime-genapp'

const draft = synthesize('Press Pulse to change spark from 1 to 3, 3 to 7, 7 to 15')
if (draft?.complete && isProgram(draft.source)) {
  const m = createMachine(draft.source)
  m.press('Pulse')
  console.log(m.read('spark')) // 3
  const next = m.fork(draft.source + '\nbutton Invert => spark *= -1')
  next.press('Invert')
  console.log(next.read('spark'), m.read('spark')) // -3 3
  next.undo()
}
console.log(inferRule(['x'], [[0, 1], [1, 4], [2, 7]])) // x * 3 + 1
console.log(anticipate('Enter height and width. Show a design.')) // ['height', 'width']
```

`synthesize(text, previousSource?)` returns `null` when no program intent is detected. An incomplete result has `complete: false` with `unparsed` clauses. It can carry a valid `source` prefix for previews. The optional `inferred` field contains the arithmetic hypothesis obtained from input-output examples. `anticipate(text)` extracts up to four names of provisional inputs. A name is not a program. Keep typed values local and require a compatible control before moving them.

`isProgram(value)` accepts a string only after compilation and a successful initial calculation. `createMachine(source)` throws on mistakes. Its immutable `view` array contains the visible parts and their IDs, values, labels, guard states and input options. `set(name,value)` accepts values for user inputs only. `press(labelOrId, indexOrX?, y?)` handles buttons, rows, cells and coordinates. A disabled button returns false. Invalid writes throw with no partial mutation. `read(name)` returns an immutable value. There is no browser dependency.

`fork(newSource)` carries compatible values only for the same title and unchanged declarations. It can throw if an old value breaks a new calculation. The playground shows a warning and starts from the new defaults in that case. Undo is bounded, and entries invalid under a new rule are skipped. See the [program reference](program.md) for the full language and limits.

## Learn simultaneous updates

`inferEvolution(names, frames, extra?)` fits the next values of two or three fields from a sequence. It returns one expression per field or `null` when the observations do not establish a unique supported update. Every expression reads the same old values. Each optional extra example is a separate `[before, after]` pair. To answer an underdetermined request through text, use the returned question with `answerExample`.

```js
import { answerExample, inferEvolution, synthesize } from 'realtime-genapp'
const sequence = [[2,3], [3,5], [5,8], [8,13], [13,21]]
console.log(inferEvolution(['x','y'],sequence)) // ['y', 'x + y']
const text = 'Press Rise to change seed and stem from 1 1 to 2 2 to 3 3 to 4 4 to 5 5'
const result = synthesize(text)
if (result?.question) {
  console.log(result.needsExamples, result.question.values) // asks about [1, 0]
  const next = answerExample(text, result.question, '2 and 1')
  if (next) console.log(synthesize(next)?.inferred)
}
```

## Feed a turn

```js
import { createSession } from 'realtime-genapp'

const session = createSession({
  initial: [],
  policy: 'guarded',
  onChange({ phase, visible, changed }) {
    if (changed) console.log(phase, visible)
  }
})

const first = session.begin()
first.preview('10분')
first.preview('10분 타이머')
first.preview('15분 타이머')          // correction replaces the hypothesis
first.commit('15분 타이머와 메모장')

const second = session.begin()
first.commit('stale answer')         // null, no state change
second.preview('메모장 빼 줘')         // guarded mode defers removal
second.cancel()                      // restore committed composition
```

Each turn reads the **last committed definition** as its base. Pass the complete current text each time. Never append incremental strings unless the transcription service explicitly sends deltas. Begin a new turn for the next utterance. A new turn cancels the previous one.

| API | Contract |
| --- | --- |
| `createSession(options?)` | Options include `initial`, `policy`, `planner`, `guard`, `onChange`. The initial snapshot is available as `state` without a callback. |
| `session.begin({ policy }?)` | Returns a handle with a unique increasing `id` within this session and an `active` flag. |
| `turn.preview(text)` | Emits a preview or a waiting snapshot. Waiting shows the committed app. |
| `turn.commit(text)` | Always plans the full text. An unknown request produces `unrecognized` and restores the base. |
| `turn.stage(app)`, `turn.finish(app)` | Directly supply a complete cumulative app. These bypass preview policy, validate every spec and throw on invalid data. |
| `turn.cancel()`, `session.cancel()` | Restore the committed definition. An inactive turn returns null from every action. |
| `session.replace(app)` | Validate and commit a full app, cancelling any earlier turn. |
| `session.state` | Immutable `{id, phase, visible, committed, changed}`. The changed flag tracks definition changes, not edits inside widgets. |
| `plan(text, previous?, recipes?)` | Returns an ordered app, `[]` for removing everything, or `null` for an unrecognized request. |
| `valid(value)` | Type guard for a complete app. Validate any external data. |

The built-in policies are `final` (only plan on commit), `eager` (show any parsed hypothesis), `confirmed` (two distinct consecutive texts must produce the same JSON) and `guarded` (default, use explicit intent and argument checks). The demo uses eager mode for typing and guarded mode for speech. Supply a synchronous `planner(text, previous)` and a `guard(text, next, previous)` to customize behavior. For external async work use turn handles and abort the transport separately.

## Render in a browser

```js
import { mount } from 'realtime-genapp/browser'
import 'realtime-genapp/widgets.css'

const app = mount(document.querySelector('#app'), {
  language: 'ko',
  policy: 'guarded'
})

const turn = app.session.begin()
turn.preview('이십 분 타이머')
turn.commit('이십 분 타이머와 메모장')
// Use this on teardown.
app.destroy()
```

Mount owns the container's children. The renderer uses the element's nearest language attribute unless given `ko` or `en`. Field labels, checklist items and titles are data, so they keep their original language. The CSS is scoped under `.genlet` and references a local landscape asset. Keep it beside the stylesheet when serving files directly.

The demo, SDK and standalone export share a responsive renderer. It reads the program's control order and result types. For a form followed by results, containers at least 728 CSS pixels wide show the two groups side by side. Narrower containers stack them. Interleaved controls and results keep their source order. The renderer supplies grouping, icons, focus styles and action colors. The generated program supplies data and behavior, with no layout markup or CSS. [Compare two generated apps](media/daero-apps.png).

For a renderer without a planner, use `createRenderer(container, options?)` and `render(app, committedApp?)`. Passing the last committed app protects its instances from eviction during speculative revisions. Call `destroy()` when done. Use different instances for different users.

## Stream whole records

```js
import { decodeLine } from 'realtime-genapp'

async function consume(session, records) {
  const turn = session.begin()
  const next = []
  try {
    for await (const record of records) {
      if (!turn.active) return
      if (record.done === true && next.length) return turn.finish(next)
      next.push(decodeLine(record.line))
      turn.stage(next)
    }
    throw new Error('Missing end marker')
  } catch (error) {
    turn.cancel()
    throw error
  }
}
```

This example expects a trusted transport that frames complete lines, bounds the input and signals completion. The repository server demonstrates a bounded SSE to NDJSON bridge. Validate data even if the upstream promises structured output. Keep network effects out of provisional callbacks.

## Records and limits

Order is display order. One program can share a surface with up to seven catalog records. Each record type can occur once. A program can have many fields, displays and actions within its source limits. Every prefix must form a valid app. Unknown keys are rejected. Integers are base ten. String lengths are measured in JavaScript UTF-16 code units.

| Long form | Compact equivalent | Limits |
| --- | --- | --- |
| `{"type":"program","source":"app Echo\nnum n = 2\nshow Out = n * 4"}` | `["program","app Echo\nnum n = 2\nshow Out = n * 4"]` | 6,144 units and 80 lines. [Syntax](program.md) |
| `{"type":"timer","seconds":600,"rest":300}` | `["timer",600,300]` | Both 1–5,999 seconds |
| `{"type":"checklist","items":["A","B"]}` | `["checklist",["A","B"]]` | 0–20 items of 1–80 characters |
| `{"type":"notes"}` | `["notes"]` | Text stays in the viewer |
| `{"type":"counter","goal":8}` | `["counter",8]` | 1–999 |
| `{"type":"tracker","title":"Costs","fields":[{"label":"Cost","kind":"number","unit":"KRW"}]}` | `["tracker","Costs",[["Cost","number","KRW"]]]` | Title 1–36, 1–4 distinct fields. Labels 1–16, units 1–8 for numbers. Other kinds are text and date. |
| `{"type":"split","amount":{"sum":"Cost"},"people":4}` | `["split",{"sum":"Cost"},4]` | A prior tracker number column with unit KRW, 원 or no unit. A literal amount may instead be 0–999,999,999 won. People 1–99. |
| `{"type":"calculator","title":"Total","formula":"Price 45 * Qty 3"}` | `["calculator","Total","Price 45 * Qty 3"]` | Title 1–36, formula up to 240 characters |

`encodeLine(spec)` and `decodeLine(text)` handle individual compact records. They check the local shape. Use `valid(app)` or a session to check inter-record references before rendering. The two encodings specify the same behavior. This project has its own wire format.

In the model bridge each next program packet contains the **entire longer source**. Verify that it starts with the last source followed by a newline, and stage `[packet.spec]` on the same turn. Replace that single record on every update. Commit only after the explicit end marker. The [gateway](../server.js) checks the sequence independently of the browser.

### Arithmetic

`parseFormula(source)` returns `null` or an object with `fields` and `evaluate(values)`. The grammar supports binary addition, subtraction, multiplication, division and parentheses. Multiplication and division bind first. A named number such as `Discount 20%` becomes an editable field. Bare numbers are constants. Percentages divide by 100. Unit names are display metadata and do not trigger conversions.

The parser allows up to 12 operands, eight unique field labels, six nested parenthesis levels and six decimal places in initial values. Division by zero and non-finite results return null. Arithmetic uses JavaScript numbers. Use a domain-specific implementation for accounting or other precision-critical work.

### Compile Markdown once

To add a private overlay while keeping the built-in shortcuts, pass the Markdown source to `createPlanner`. This precompiles the pattern lookup and returns matching planner and guard functions. It rejects conflicts with the built-in catalog and exposes the normalized personal names in `aliases`.

```js
import { createPlanner, createSession } from 'realtime-genapp'

const book = createPlanner(markdown)
const session = createSession(book)
session.begin().preview('study 25 min rest 5 min')
```

To supply a complete replacement catalog instead, use the lower-level API below.

```js
import { compileRecipes, createSession, plan, ready } from 'realtime-genapp'

const recipes = compileRecipes(markdown)
const session = createSession({
  planner: (text, previous) => plan(text, previous, recipes),
  guard: (text, next, previous) => ready(text, next, previous, recipes)
})
```

The small Markdown subset accepts a level-two heading of aliases separated by a vertical bar and one triple-backtick block tagged `daero`. Existing `genlet` blocks can appear alongside `daero` blocks. The same validation rules apply to both. The compiler ignores prose, trims and lowercases aliases, and rejects duplicate aliases or invalid records. A supplied map replaces the built-in aliases. It does not replace the natural language rules. See the repository's `recipes.md` for examples.

An alias can include typed numeric slots. For example, save this recipe and try `study 25 min rest 5 min`.

````md
## study mode | study {minutes} min rest {break} min

```daero
["timer",1200,300]
["notes"]
```
````

| Slot | Existing field to override | Input |
| --- | --- | --- |
| `{minutes}` | timer.seconds | Whole minutes, multiplied by 60 |
| `{seconds}` | timer.seconds | Seconds |
| `{break}` | timer.rest | Whole minutes, multiplied by 60 |
| `{people}` | split.people | People |
| `{amount}` | split.amount | Won, literal amounts only |
| `{goal}` | counter.goal | Count |

The heading controls overrides. Initial records must form a complete, valid app. Literal aliases use those defaults and take precedence over patterns. Parameterized aliases require at least one letter, no literal digits or number signs, and separators between slots. Each field can appear once. A slot cannot insert text or select another component. Patterns with identical literal parts are ambiguous and rejected. Recognized integers must still pass all field limits. Some spoken quantities are normalized next to recognized English or Korean units. For portable recipes, always test the digit form too. Custom guards can use exact recipe matches to decide when a partial should be displayed.

## State boundary

A snapshot contains configuration only. The DOM renderer owns running timers, edited values and rows. Reusing the same renderer preserves compatible local state. Notes, checklist and counter are keyed by type. Timers are keyed by durations, calculators by title and formula, and trackers by title and fields. Literal bill edits are remembered by the corresponding original parameter. Changing configuration can switch to a different instance. A bounded cache keeps 40 recently used instances. A hidden timer uses wall-clock time when shown again.

Cancel restores the prior **composition**. It does not undo an edit the user made to a shared widget while a preview was visible. The runtime provides no persistence or remote actions. Use a fresh renderer to clear private state.
