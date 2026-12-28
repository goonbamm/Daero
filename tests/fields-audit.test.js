import { test } from 'node:test'
import assert from 'node:assert/strict'
import { inspect, times, infer, align } from '../research/fields/voice-check.js'
import { mismatch } from '../research/fields/check.js'
import { hard, primary, sample } from '../research/fields/study.js'

function visible(text, at) {
  const app = infer(text)
  return {
    text,
    at,
    source: app.source,
    controls: [...app.filters.map((x) => x.filter), ...app.columns.map((x) => x.key)],
  }
}
test('late changes never inherit credit from a better earlier recognition', () => {
  const early = visible('서울 지점의 평균 대기 시간은?', 980)
  const q = infer(early.text).query
  const late = visible('서울 지점의 대기 시간 합계는?', 1280)
  const log = { frames: [early, late], duration: 1000, ended: 1042 }
  const result = times(log, q)
  assert.deepEqual(result.ok, [true, true, false, false])
  assert.equal(result.stable, null)
  assert.equal(result.stalled, true)
  assert.equal(inspect(q, { ...early, controls: [] }).reason, 'not visible')
  assert.equal(inspect(q, { ...early, source: late.source }).reason, 'other source')
  assert.equal(inspect(q, { ...early, controls: early.controls.slice(1) }).reason, 'controls')
  assert.deepEqual(times({ ...log, ended: 950, frames: [early] }, q).ok, [false, true, true, true])
})
test('spacing in a label can vary while a value or bound cannot', () => {
  const expected = infer('서울 지점의 평균 대기 시간은?').query
  const heard = infer('서울 지점의 평균 대기시간은?').query
  assert.equal(mismatch(align(expected, heard), heard), null)
  for (const p of [{ value: '서 울' }, { cmp: '<' }]) {
    const changed = { ...heard, where: [{ ...heard.where[0], ...p }] }
    assert.equal(mismatch(align(expected, changed), changed), 'conditions')
  }
})
test('the public browser sample is fixed before observing any passes', () => {
  const rows = Array.from({ length: 300 }, (_, i) => ({
    id: i,
    duplicate: i % 3 === 0 ? 'local' : null,
    form: i % 4 === 1,
    unknown: i % 5,
  }))
  const subset = sample(rows, 'test')
  assert.equal(subset.length, 100)
  assert.deepEqual(sample(rows.toReversed(), 'test'), subset)
  assert.equal(
    subset.every((i) => primary(rows[i])),
    true
  )
  assert.equal(hard({ unknown: 1, form: true }), true)
  assert.equal(hard({ unknown: 0, form: true }), false)
})
