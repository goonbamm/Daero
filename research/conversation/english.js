// Measure the *ordinary* planner with its routing restrictions separately
// from the dedicated record desk. Use only raw annotations from prepare.py.
import assert from 'node:assert/strict'
import { createRecordPlanner } from 'realtime-genapp/records'
import { proposalFor } from '../../public/schema.js'
import { study, grade, primary, hard, quantile, ms, readRows } from '../fields/study.js'

const [part, dir] = process.argv.slice(2)
if (!dir) throw Error('Usage: node research/conversation/english.js dev|test DATA_DIR')
const { inputs, engines } = study(dir, part)
const { planner } = createRecordPlanner()
const rows = inputs.filter((e) => primary(e.info))
const verbose = process.argv.includes('--verbose')
const record = (text) => {
  const policy = proposalFor(planner(text))
  return policy?.features.includes('learned:records') ? policy : null
}
for (const { row } of rows.slice(0, 96)) record(row.question)
const measure = rows.map(({ row, info }) => {
  const text = row.question
  const start = performance.now()
  const result = record(text)
  const time = ms(performance.now() - start)
  const { reason, passed } = grade(row, result)
  if (verbose && !result && part === 'dev' && !grade(row, engines.learned(text)).reason)
    console.log(text)
  return { hard: hard(info), time, selected: !!result, pass: !reason, steps: passed }
})
const stored =
  part === 'test'
    ? readRows(new URL('../results/conversation/english.jsonl', import.meta.url))
    : null
for (const [i, subset] of [measure, measure.filter((r) => r.hard)].entries()) {
  const times = subset.map((s) => s.time)
  const result = {
    part,
    count: subset.length,
    selected: subset.filter((s) => s.selected).length,
    correct: subset.filter((s) => s.pass).length,
    steps: subset.reduce((t, s) => t + s.steps, 0),
    median: quantile(times, 0.5),
    p95: quantile(times, 0.95),
  }
  if (stored)
    for (const key of ['part', 'count', 'selected', 'correct', 'steps'])
      assert.equal(result[key], stored[i][key])
  console.log(JSON.stringify(result))
}
assert.equal(rows.length, part === 'dev' ? 2373 : 4485)
