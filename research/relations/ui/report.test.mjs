import assert from 'node:assert/strict'
import test from 'node:test'
import { schedule, summarize } from './report.mjs'

const goals = Array.from({ length: 8 }, (_, id) => ({ id, text: String(id) }))
const meta = { count: goals.length, repeats: 1 }
function examples() {
  return [...schedule(goals, 1)].map((row) => ({
    ...row,
    sync: 1,
    first: 2,
    ms: row.arm === 'control' ? 20 : 25,
    load: row.arm === 'control' ? 100 : 110,
    response: 'stale',
    declined: true,
    control: null,
    errors: [],
  }))
}

test('each goal, width and mode has an adjacent balanced pair and reverses on repeat', () => {
  const rows = [...schedule(goals, 2)]
  assert.equal(rows.length, 8 * 12 * 2)
  const cells = Object.groupBy(rows, (r) => [r.id, r.width, r.mode].join('-'))
  assert.equal(Object.keys(cells).length, 8 * 6)
  for (const [a, b, c, d] of Object.values(cells)) {
    assert.equal(a.pair, b.pair)
    assert.notEqual(a.arm, b.arm)
    assert.equal(a.arm, d.arm)
    assert.equal(b.arm, c.arm)
  }
  const leads = rows.filter((r) => r.position === 1 && r.repeat === 1)
  for (const group of Object.values(Object.groupBy(leads, (r) => r.width + r.mode))) {
    assert.equal(group.filter((r) => r.arm === 'candidate').length, 4)
  }
})

test('inclusive pooled limits, nearest-rank p95 and all declines retained', () => {
  const rows = examples()
  const typing = rows.filter((r) => r.mode === 'typing' && r.arm === 'candidate')
  typing[0].ms = 30
  typing[1].ms = 500
  const result = summarize(meta, rows)
  assert(result.timingPassed)
  assert.deepEqual(result.pooled.typing.delta, { p50Ms: 5, p95Ms: 10, loadPct: 10 })
  assert.equal(result.pooled.typing.candidate.declined, 24)
  assert.equal(result.pooled.typing.candidate.primary.n, 0)
  typing[0].ms = 31
  assert.equal(summarize(meta, rows).timingPassed, false)
})

test('incomplete, damaged and misordered observations cannot pass', () => {
  const rows = examples()
  rows[1].ms = null
  rows[1].errors.push('Timeout')
  const result = summarize(meta, rows)
  assert.equal(result.timingPassed, false)
  assert.equal(result.pooled.submit.paired.missing, 1)
  assert.equal(result.pooled.submit.candidate.ms.missing, 1)
  assert.equal(result.errors.length, 1)
  assert.throws(() => summarize(meta, rows.slice(1)), /Interrupted run/)
  rows[0] = rows[1]
  assert.throws(() => summarize(meta, rows), /observation/)
})
