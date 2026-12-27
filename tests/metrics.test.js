import assert from 'node:assert/strict'
import test from 'node:test'
import { replay, summarize, median, policies } from '../research/metrics.js'
const timer = { type: 'timer', seconds: 600, rest: 300 }
const notes = { type: 'notes' }
const trace = {
  target: [timer, notes],
  speechEnd: 1250,
  events: [
    [100, '10분'],
    [250, '타이머 20분'],
    [450, '10분 타이머'],
    [800, '10분 타이머랑 메모장'],
    [1750, '10분 타이머랑 메모장'],
  ],
}
test('a provisional match followed by a wrong value cannot count as an early success', () => {
  assert.deepEqual(replay(trace, 'eager'), {
    match: true,
    negative: false,
    abstained: false,
    leadMs: 1300,
    relativeMs: -800,
    wrongMs: 200,
    revisions: 2,
  })
  const final = replay(trace, 'final')
  assert.equal(final.leadMs, 0)
  assert.equal(final.relativeMs, 500)
  assert.equal(final.wrongMs, 0)
})
test('never count a wrong final app as a fast response and charge negative previews', () => {
  const negative = replay({ ...trace, target: null }, 'eager')
  assert.equal(negative.leadMs, null)
  assert.equal(negative.wrongMs, 1650)
  const bad = replay(
    {
      ...trace,
      events: [
        [20, '10분 타이머'],
        [1200, '영화'],
      ],
    },
    'eager'
  )
  assert.equal(bad.match, false)
  assert.equal(bad.relativeMs, null)
  assert.equal(bad.revisions, 1)
  const wrong = replay({ ...trace, events: [[20, '20분 타이머']] }, 'guarded')
  const counts = summarize([bad, negative, wrong])
  assert.equal(counts.negativeFalseAccepts, 1)
  assert.equal(counts.declined, 1)
  assert.equal(counts.wrongFinal, 1)
  assert.equal(counts.solved + counts.declined + counts.wrongFinal, counts.positive)
  assert.equal(median([null, 0, 10]), 5)
})
test('edits must reach the changed control and retain old controls', () => {
  const withOld = {
    ...trace,
    initial: [timer],
    events: [
      [300, '메모장'],
      [500, '메모장 추가'],
      [800, '메모장 추가해 줘'],
    ],
  }
  assert.equal(replay(withOld, 'eager').wrongMs, 200)
  assert.equal(replay(withOld, 'eager').leadMs, 300)
  for (const policy of policies) assert.equal(replay(withOld, policy).match, true)
  assert.throws(() =>
    replay(
      {
        ...trace,
        events: [
          [20, ''],
          [20, ''],
        ],
      },
      'eager'
    )
  )
})
