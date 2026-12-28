// Paired first-program checks. Keep the observed browser log separate from
// SDK replays. The app sees only the sentence, never the target or probes.
import assert from 'node:assert/strict'
import { createRecordPlanner } from 'realtime-genapp/records'
import { proposalFor } from '../../public/schema.js'
import { readRows, hashFile, quantile } from '../fields/study.js'
import { check, mismatch, probes } from '../fields/check.js'
import { align } from '../fields/voice-check.js'
import { inspect } from '../conversation/screen.js'

const read = (path) => readRows(new URL(path, import.meta.url))
const planners = [createRecordPlanner(), createRecordPlanner('', { infer: true })]
function grade(planner, text, expected) {
  const specs = planner.planner(text)
  const design = proposalFor(specs)
  if (!design?.query || !design.features.includes('learned:records'))
    return { reason: 'no book', passed: 0 }
  assert.equal(specs[0].source, design.source)
  const target = align(expected, design.query)
  const reason = mismatch(target, design.query)
  if (reason) return { reason, passed: 0 }
  return check(target, design.source, true)
}
function compare(rows, logs = null) {
  const results = rows.map(({ id, query, request }, i) => {
    if (logs) assert.equal(logs[i].id, id)
    const text = logs ? logs[i].frames.at(-1)?.screen?.text : request
    const [before, after] = planners.map((p) => grade(p, text, query))
    return {
      id,
      before: !before.reason,
      after: !after.reason,
      steps: after.reason ? 0 : after.passed,
      reason: after.reason,
    }
  })
  const count = (f) => results.filter(f).length
  const counts = [
    count((r) => r.before),
    count((r) => r.after),
    count((r) => !r.before && r.after),
    count((r) => r.before && !r.after),
    results.reduce((n, r) => n + r.steps, 0),
  ]
  console.log('off, on, gains, losses, steps', counts)
  return { counts, results }
}

const old = read('../conversation/goals.jsonl')
console.log('Exposed text')
assert.deepEqual(compare(old).counts, [18, 40, 22, 0, 450])
for (const [mode, expected] of [
  ['standard', [9, 19, 10, 0, 208]],
  ['drafts', [10, 20, 10, 0, 222]],
]) {
  console.log('Exposed final transcript', mode)
  const logs = read('../results/conversation/first-' + mode + '.jsonl').slice(1)
  assert.equal(logs.length, old.length)
  assert.deepEqual(compare(old, logs).counts, expected)
}

const briefs = read('briefs.jsonl')
assert.equal(
  hashFile('../meaning/briefs.jsonl'),
  'ff78035a845046e71464ca7996f33115d4888311fc96c4a0e211a86349184068'
)
assert.equal(
  briefs.reduce((n, r) => n + probes(r.query).length, 0),
  442
)
if (process.argv.includes('--development')) process.exit(0)
// Pin the unedited first attempts after scoring the frozen build.
assert.equal(
  hashFile('../meaning/goals.jsonl'),
  '00a7660a3ab29dd369a69a37985751cd86f67d9bc4bb29e7cf16b76c58ab3ee4'
)
assert.equal(
  hashFile('../meaning/browser.jsonl'),
  '363ae219ecba78b5d4162ff89d11a91f85d52c9dc529d1babe9206a5a3efa35d'
)
const goals = read('goals.jsonl')
assert.equal(goals.length, 40)
for (const [i, goal] of goals.entries()) {
  const { id, stratum, query } = briefs[i]
  assert.deepEqual([goal.id, goal.stratum, goal.query], [id, stratum, query])
  assert.equal(typeof goal.request, 'string')
}
const [header, ...logs] = read('browser.jsonl')
assert.equal(header.infer, true)
assert.equal(header.html, '1f216c300b9cf6daa5db14bb1a3c5268a62155c75daa95b51d00d5e49ac84ca3')
assert.equal(header.goals, hashFile('../meaning/goals.jsonl'))
assert.equal(logs.length, goals.length)
console.log('New text')
const { counts, results } = compare(goals)
for (const [i, row] of logs.entries()) {
  const { id, query, request } = goals[i]
  assert.equal(row.id, id)
  assert.equal(row.screen.text, request)
  assert.ok(row.sync > 0 && row.frames >= row.sync)
  const { app, reason, target } = inspect(query, row.screen, true, { infer: true })
  if (reason) assert.equal(row.reason, reason)
  else if (!row.reason) {
    assert.equal(row.source, app.source)
    assert.equal(check(target, app.source, true).reason, null)
    assert.equal(row.passed, probes(target).length)
  } else assert.ok(['actual program', 'DOM action'].includes(row.reason))
  if (row.reason) assert.equal(row.passed, 0)
  if (process.argv.includes('--verbose'))
    console.log(id, results[i].before, results[i].reason, row.reason, request)
}
for (const group of [0, 1, 2, 3]) {
  const start = group * 10
  const block = results.slice(start, start + 10)
  console.log(
    goals[start].stratum,
    block.filter((r) => r.before).length,
    block.filter((r) => r.after).length,
    logs.slice(start, start + 10).filter((r) => !r.reason).length
  )
}
const successes = logs.filter((r) => !r.reason).length
const times = (key) =>
  [0.5, 0.95].map((q) =>
    quantile(
      logs.map((r) => r[key]),
      q
    )
  )
console.log(
  'Browser',
  successes,
  'steps',
  logs.reduce((n, r) => n + r.passed, 0),
  'sync',
  times('sync'),
  'frames',
  times('frames')
)
console.log('Target met', successes >= 32 && counts[1] > counts[0])
assert.deepEqual(counts, [0, 1, 1, 0, 10])
assert.deepEqual(
  logs.filter((r) => !r.reason).map((r) => r.id),
  ['read-13']
)
assert.deepEqual(times('sync'), [15.3, 36.9])
assert.deepEqual(times('frames'), [27, 52.8])
