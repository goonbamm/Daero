# Genlet SDK

ES modules, no runtime dependencies. The root entry point is headless. The optional browser entry needs a DOM. TypeScript declarations ship with both. With a checkout use relative paths to `public/index.js`, `public/browser.js` and `public/widgets.css`. In a bundler install `github:goonbamm/realtime-genapp`.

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

Order is display order. At most one instance per type, seven total. Every prefix must form a valid app. Unknown keys are rejected. Integers are base ten. String lengths are measured in JavaScript UTF-16 code units.

| Long form | Compact equivalent | Limits |
| --- | --- | --- |
| `{"type":"timer","seconds":600,"rest":300}` | `["timer",600,300]` | Both 1–5,999 seconds |
| `{"type":"checklist","items":["A","B"]}` | `["checklist",["A","B"]]` | 0–20 items of 1–80 characters |
| `{"type":"notes"}` | `["notes"]` | Text stays in the viewer |
| `{"type":"counter","goal":8}` | `["counter",8]` | 1–999 |
| `{"type":"tracker","title":"Costs","fields":[{"label":"Cost","kind":"number","unit":"KRW"}]}` | `["tracker","Costs",[["Cost","number","KRW"]]]` | Title 1–36, 1–4 distinct fields. Labels 1–16, units 1–8 for numbers. Other kinds are text and date. |
| `{"type":"split","amount":{"sum":"Cost"},"people":4}` | `["split",{"sum":"Cost"},4]` | A prior tracker number column with unit KRW, 원 or no unit. A literal amount may instead be 0–999,999,999 won. People 1–99. |
| `{"type":"calculator","title":"Total","formula":"Price 45 * Qty 3"}` | `["calculator","Total","Price 45 * Qty 3"]` | Title 1–36, formula up to 240 characters |

`encodeLine(spec)` and `decodeLine(text)` handle individual compact records. They check the local shape, not inter-record references. Always use `valid(app)` or a session before rendering. The two encodings specify the same behavior. This is a project-specific format, not an A2UI or SpecStream implementation.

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

The small Markdown subset accepts a level-two heading of aliases separated by a vertical bar and one triple-backtick block tagged `genlet`. The compiler ignores prose, trims and lowercases aliases, and rejects duplicate aliases or invalid records. A supplied map replaces the built-in aliases. It does not replace the natural language rules. See the repository's `recipes.md` for examples.

An alias can include typed numeric slots. For example, save this recipe and try `study 25 min rest 5 min`.

````md
## study mode | study {minutes} min rest {break} min

```genlet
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
