import { test } from 'node:test'
import assert from 'node:assert/strict'
import { plan } from '../public/index.js'
import { replay } from '../research/purpose/exercise.js'
import { check } from '../research/purpose/diagnose.js'

function probe(request, task, errors) {
  const source = plan(request)[0].source
  const goal = { group: 'ratios', task }
  const run = check(goal, source)
  assert.ok(run.passed, run.reason)
  assert.ok(replay(goal, run.trace))
  for (const patch of errors)
    assert.ok(!check({ ...goal, task: { ...task, ...patch } }, source).passed)
  const truncated = run.trace.slice(0, -1)
  assert.throws(() => replay(goal, truncated))
  return run.trace
}

test('rate check needs the original unit and three independent measurements', () => {
  const reference = {
    mode: 'measured',
    unit: '병',
    amount: 5,
    period: 3,
    extent: 1,
    hours: true,
    whole: true,
  }
  const trace = probe('3분에 5병을 채운다면 1시간 동안 몇 병?', reference, [
    { amount: 4 },
    { period: 1 },
    { extent: 2 },
    { unit: '개' },
    { hours: false },
    { whole: false },
  ])
  assert.equal(trace.length, 4)
  probe(
    '2분에 5주걱을 만든다면 두 시간 동안 몇 주걱?',
    {
      ...reference,
      unit: '주걱',
      period: 2,
      extent: 2,
      whole: false,
    },
    [{ whole: true }]
  )
})

test('comparison check rejects swapped roles, reversed sorting and an unweighted mean', () => {
  const aggregate = { mode: 'aggregate', key: '노선', base: '연료', part: '거리', high: true }
  const trace = probe('노선별로 연료 합계 대비 거리 합계가 가장 긴 곳은?', aggregate, [
    { key: '연료' },
    { base: '거리', part: '연료' },
    { high: false },
  ])
  assert.equal(trace.length, 17)
  const mean = plan('노선별로 연료 대비 거리의 평균이 가장 높은 곳은?')[0].source
  assert.ok(!check({ group: 'ratios', task: aggregate }, mean).passed)
  const task = { mode: 'proportion', key: '공방', base: '구운 접시', part: '금이 간', high: false }
  const rows = probe('공방별로 구운 접시 중 금이 간 비율이 가장 낮은 곳은?', task, [
    { mode: 'aggregate' },
    { high: true },
    { base: '먹은 접시' },
  ])
  // Keep the labels and ordering but corrupt an intermediate numeric answer.
  const table = rows[12][1].groups.find((g) => g.labels.some((s) => s.includes('비율')))
  table.rows[0][table.labels.findIndex((s) => s.includes('비율'))] = '11'
  assert.throws(() => replay({ group: 'ratios', task }, rows), /Wrong aggregate/)
})
