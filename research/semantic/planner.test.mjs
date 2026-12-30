import assert from 'node:assert/strict'
import { test, after } from 'node:test'
import { createSemantic } from './planner.mjs'
import { createGuard } from '../guard/planner.mjs'
import { grades } from '../execute/traces.mjs'
const p = createSemantic()
after(() => p.close())
test('local encoder scores Korean requests, including changed quantities', () => {
  for (const [time, n] of [
    ['8분', 480],
    ['4분', 240],
  ]) {
    const a = p.inspect('달걀 삶을 때 딱 ' + time + '만 재 줘')
    assert.equal(a.path, 'action')
    assert.equal(a.prediction.top[0][0], 'act.timer')
    assert.equal(a.specs[0].seconds, n)
  }
})
test('bind a group inferred from language into executable per-item state', () => {
  const a = p.inspect('소모임에서 걷은 돈을 적고 멤버 단위로 합쳐 봐야겠어')
  assert.equal(a.path, 'record')
  assert.deepEqual(a.checks, [])
  assert.equal(a.contract.groupName, '멤버')
  const r = grades(a.specs[0].source, {
    fields: [
      ['text', '멤버'],
      ['num', '돈'],
    ],
    output: 'table',
    rows: [
      ['가', 5],
      ['나', 7],
      ['가', 4],
    ],
    expected: [
      [['가', 5]],
      [
        ['가', 5],
        ['나', 7],
      ],
      [
        ['가', 9],
        ['나', 7],
      ],
    ],
  })
  assert.ok(r.hit, JSON.stringify(r))
})
test('keep complex operators in the existing planner', () => {
  const old = createGuard()
  for (const q of [
    '버스마다 한도 5천 원까지만 비용을 합산해 줘',
    '학생마다 두 시험의 합계가 70점 이상인 이름을 보여 줘',
  ]) {
    assert.deepEqual(p(q), old(q))
  }
})
test('a sensor is not a manual entry and long requests are not cut silently', () => {
  assert.equal(p('블루투스 센서를 연동해서 운동 시간을 알려 줘'), null)
  assert.equal(p('가'.repeat(600)), null)
})
test('two explicit teams get local controls', () => {
  const a = p.inspect('두 팀의 점수판이 필요해')
  assert.equal(a.label, 'act.score')
  assert.match(a.specs[0].source, /점수판/)
})
