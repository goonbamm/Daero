// A sensitivity analysis chosen after reading the aligned development errors.
// Keep the original rankings as well as this transparent extra baseline.
import assert from 'node:assert/strict'
import { capture, questions, read, typed } from './evaluate.mjs'
import { order } from '../candidates.js'
import { loadSelector } from '../score.js'
import { preferKey } from '../suffix.js'
import model from '../model/selector.json' with { type: 'json' }
import { createPlanner } from '../planner.js'
const infer = createPlanner({ parse: typed.parse })
const scorer = loadSelector(model)
const data = questions([...read('first'), ...read('more')]).map((q) =>
  capture({ ...q, minimal: true }, typed)
)
const variants = ['rule', 'cp', 'suffix', 'suffixCP']
const rows = data.map(({ q, analysis, pool, outcomes }) => {
  const rank = order(pool, analysis, scorer, 0.125)
  const top = [pool, rank, preferKey(q.text, pool), preferKey(q.text, rank)].map((ordered) => {
    const i = pool.findIndex((x) => x.source === ordered[0]?.source)
    return { rank: i + 1, pass: outcomes[i]?.pass ?? false }
  })
  assert.equal(infer(q.text)?.packet.title, rank[0]?.packet.title)
  assert.equal(infer(q.text)?.source, rank[0]?.source)
  return { id: q.id, ...Object.fromEntries(variants.map((name, i) => [name, top[i]])) }
})
const summary = Object.fromEntries(
  variants.map((k) => [
    k,
    {
      success: rows.filter((r) => r[k].pass).length,
      pairs: rows.filter((r, i) => i % 2 && r[k].pass && rows[i - 1][k].pass).length,
      wrong: rows.filter((r) => r[k].rank && !r[k].pass).length,
      gainsOverRule: rows.filter((r) => !r.rule.pass && r[k].pass).map((r) => r.id),
      lossesOverRule: rows.filter((r) => r.rule.pass && !r[k].pass).map((r) => r.id),
      differentProgramFromCP: rows.filter((r) => r.cp.rank !== r[k].rank).map((r) => r.id),
    },
  ])
)
for (const { text } of read('out').map((x) => (typeof x === 'string' ? { text: x } : x)))
  assert.equal(infer(text), null)
console.log(
  JSON.stringify(
    { posthoc: true, outOfScope: read('out').length, falseApps: 0, summary, rows },
    null,
    2
  )
)
