// Audit the closed composer, not the expressiveness of programs in general.
// The names of computed operands are reviewed by hand. Fail on a new call
// site or a change in the sealed source before applying that review.
import ts from 'typescript'
import { readFileSync } from 'node:fs'
import assert from 'node:assert/strict'
import { compose, roles } from '../compose.js'
import { decode, vocabulary } from '../codec.js'
import { sha, read } from '../field/mask.mjs'
import { make } from '../training/generator.mjs'
import { free } from './represent/free.mjs'
const local = (s) => new URL(s, import.meta.url)
const locked = read(local('../field/frozen.json'))
const raw = readFileSync(local('../compose.js'), 'utf8')
const source = ts.createSourceFile(
  'compose.js',
  raw,
  ts.ScriptTarget.ESNext,
  true,
  ts.ScriptKind.JS
)
const terms = new Set(),
  computed = {}
function walk(n) {
  if (ts.isCallExpression(n) && n.expression.getText(source) === 'emit') {
    const arg = n.arguments[0]
    if (ts.isStringLiteral(arg)) terms.add(arg.text)
    else {
      const name = arg.getText(source)
      const line = source.getLineAndCharacterOfPosition(arg.getStart(source)).line + 1
      if (!Object.hasOwn(computed, name)) computed[name] = []
      computed[name].push(line)
    }
  }
  ts.forEachChild(n, walk)
}
walk(source)
const bounds = {
  // Inputs are literals, the date-or-text key, or a checked date/number leaf.
  type: [[56], ['num', 'text', 'date', 'time']],
  // Closed rowValue grammar at lines 63–82.
  kind: [
    [76, 81],
    ['day', 'mul', 'div', 'add', 'sub', 'min', 'max', 'shift'],
  ],
  write: [[125], ['append', 'upsert']],
  test: [[133], ['gt', 'ge', 'lt', 'le']],
  'by[m]': [[165], ['gSum', 'gMean', 'gHigh', 'gLow', 'gCount']],
  // The parser supplies count or mean. Widen to all reducers for safety.
  outer: [[172], roles.reducer],
  extreme: [[175], roles.extreme],
  op: [[184], roles.reducer],
  m: [[192], roles.reducer],
}
assert.deepEqual(
  computed,
  Object.fromEntries(Object.entries(bounds).map(([name, [sites]]) => [name, sites]))
)
const order = vocabulary.slice(1)
const set = (v) => new Set(v)
const upper = set([...terms, ...Object.values(bounds).flatMap(([, vs]) => vs)])
const examples = make(8192)
assert.equal(
  sha(JSON.stringify(examples)),
  read(local('../results/proof-8192.json')).cohorts.train.sha256
)
const seen = new Set(),
  automatic = new Set(),
  chosen = new Set()
function collect(packet, dst) {
  for (const [op] of decode(packet)) {
    assert(upper.has(op), op)
    dst.add(op)
  }
}
for (const t of examples) collect(compose(t.facts, t.edges), seen)
const controls = read(local('../field/data/controls.json.gz'))
const score = read(local('../field/data/score.json'))
for (const [i, row] of controls.rows.entries()) {
  const first = score.rows[i]
  assert.equal(first.id, row.id)
  for (const c of row.candidates) collect(c.packet, automatic)
  if (first.arms.lab.direct) collect(row.candidates[first.chosen].packet, chosen)
}
const summarize = (s) => ({ n: s.size, ops: order.filter((op) => s.has(op)) })
for (const op of upper) assert(order.includes(op))
const missed = free().map((t) => {
  const ops = t.slots.map(([op]) => op)
  const other = order.filter((op) => ops.includes(op) && !upper.has(op))
  const root = ops.some((op) => ['append', 'upsert', 'appendTo'].includes(op))
  const hash = score.rows.find((r) => r.id === t.id)
  return { id: t.id, notEmitted: other, hasRecordWrite: root, firstSuccess: hash.arms.lab.success }
})
const hashes = Object.fromEntries(
  ['compose', 'scan', 'arguments', 'codec'].map((k) => {
    const file = 'research/relations/' + k + '.js'
    const h = sha(readFileSync(local('../' + k + '.js')))
    assert.equal(h, locked.files[file])
    return [k, h]
  })
)
console.log(
  JSON.stringify(
    {
      hashes,
      codec: order.length,
      computedBounds: bounds,
      upper: summarize(upper),
      excluded: summarize(set(order.filter((op) => !upper.has(op)))),
      trainTargets: summarize(seen),
      firstCandidates: summarize(automatic),
      firstSelected: summarize(chosen),
      manualFree: missed,
    },
    null,
    2
  )
)
