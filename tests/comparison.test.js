import test from 'node:test'
import assert from 'node:assert/strict'
import { admit, verdict, reversed, supplementary } from '../research/comparison/score.js'
import { renderStats } from '../research/comparison/stats.js'
import { json } from '../research/comparison/deps.js'
import { everyday } from '../research/comparison/everyday.js'

const { formats, goals } = await json('pilot.json')

test('comparison reader only admits passive calculator examples', () => {
  for (const [name, [, example]] of Object.entries(formats))
    assert.doesNotThrow(() => admit(name, example))
  const tree = JSON.parse(formats.jsonRender[1])
  tree.elements.r.on = { press: { action: 'external' } }
  assert.throws(() => admit('jsonRender', JSON.stringify(tree)))
  const surface = JSON.parse(formats.a2ui[1])
  surface.createSurface.components[2].component = 'Button'
  assert.throws(() => admit('a2ui', JSON.stringify(surface)))
  assert.throws(() => admit('openui', formats.openui[1] + '\nq = Query("details",{})'))
  assert.throws(() => admit('genlet', formats.genlet[1] + '\nbutton Edit => 오후 += 1'))
  assert.throws(() => admit('unknown', ''))
})

test('internal identifiers do not affect a calculator score', () => {
  for (const name of ['a2ui', 'jsonRender']) {
    const raw = formats[name][1]
      .replaceAll('"a":"1"', '"price":"1"')
      .replaceAll('"a":1', '"price":1')
      .replaceAll('"/a"', '"/price"')
    assert.doesNotThrow(() => admit(name, raw))
  }
  const goal = goals[0]
  const sample = { readings: goal.expected, retained: 144, labels: ['가격', '편지 수', '총 요금'] }
  assert.equal(verdict(goal, sample).passed, true)
  assert.equal(verdict(goal, { ...sample, retained: 0 }).passed, false)
  assert.equal(verdict(goal, { ...sample, labels: ['면적', '높이', '부피'] }).passed, false)
  assert.equal(verdict(goal, { ...sample, error: 'runtime' }).passed, false)
})

test('an order correction is a supplemental result and requires new observations', () => {
  const goal = goals[1]
  const labels = ['예약 인원', '정원', '남은 자리']
  const sample = { readings: [-5, -3, -7, -10], retained: -10, labels }
  assert.equal(reversed(goal, labels), true)
  assert.equal(supplementary(goal, sample).byLabel, false)
  sample.swapped = {
    readings: goal.expected,
    retained: 10,
    labels,
    initial: [1, 1],
    singles: [4, 7],
  }
  assert.equal(verdict(goal, sample).passed, false)
  assert.deepEqual(supplementary(goal, sample), { byLabel: true, independent: true })
  sample.swapped.singles = [10, 7]
  assert.equal(supplementary(goal, sample).independent, false)
  sample.swapped = { error: 'unavailable' }
  assert.equal(supplementary(goal, sample).byLabel, false)
})

test('slow successes and failures still count toward the deadline denominator', async () => {
  const data = renderStats([
    { stableMs: 156 },
    { stableMs: 250 },
    { stableMs: 251 },
    { error: 'late' },
  ])
  assert.deepEqual([data.n, data.passed, data.before, data.stable.p50], [4, 3, 2, 250])
  const rows = await everyday()
  for (const [key, count] of [
    ['typed', 7],
    ['spoken', 6],
  ]) {
    const times = rows.map((r) => r[key]).filter(Number.isFinite)
    assert.equal(times.length, 8)
    assert.equal(times.filter((v) => v <= 250).length, count)
  }
})
