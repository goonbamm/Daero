import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createMachine } from '../../public/program.js'
import { createSession } from '../../public/session.js'
import { createDynamics } from './planner.mjs'
import { forward } from './network.mjs'
import data from './results/parity.json' with { type: 'json' }
const planner = createDynamics()
test('torch parity', () => {
  let err = 0
  data.x.forEach((x, i) =>
    forward(x.filter(Boolean)).forEach((v, j) =>
      v.forEach((n, k) => (err = Math.max(err, Math.abs(n - data.y[i][j][k]))))
    )
  )
  console.log('max deviation', err)
  assert(err < 0.0001)
})
test('variable-length reward tiers consume assigned cost only when affordable', () => {
  const r = planner.inspect('스탬프 2개 3개 4개 5개 6개 7개 8개 9개 10개 11개 12개 13개 교환')
  assert.equal(r.graph.length, 15)
  const m = createMachine(r.specs[0].source)
  for (let n = 0; n < 13; n++) assert(m.press('적립'))
  assert(m.press('11개 교환'))
  assert(!m.press('3개 교환'))
  assert(m.press('2개 교환'))
  assert(!m.press('2개 교환'))
})
test('independent states and strict bounds', () => {
  const r = planner.inspect(
    '정원 10명 입장 퇴장;정원 20명 입장 퇴장;정원 15명 입장 퇴장;정원 6명 입장 퇴장'
  )
  assert.equal(r.graph.length, 16)
  const m = createMachine(r.specs[0].source)
  for (let i = 0; i < 6; i++) assert(m.press('항목D입장'))
  assert(!m.press('항목D입장'))
  assert(!m.press('항목B퇴장'))
  assert(m.press('항목D퇴장'))
})
test('revisions do not mutate prior proposals', () => {
  const t = createSession({ planner }).begin()
  const a = t.preview('정원 3명 입장 퇴장')
  const b = t.preview('정원 5명 입장 퇴장')
  assert.notDeepEqual(a.visible, b.visible)
  assert.deepEqual(t.commit('정원 5명 입장 퇴장').visible, planner('정원 5명 입장 퇴장'))
})
test('guard restricts transfer and credits auxiliary state', () => {
  const result = planner.inspect('잔액 금액 입금 출금 부족하면 차단하고 이체')
  const m = createMachine(result.specs[0].source)
  m.set('금액', 5)
  assert(!m.press('이체'))
  assert(m.press('입금'))
  assert(m.press('이체'))
  assert.deepEqual(
    m.view.filter((x) => x.kind === 'show').map((x) => x.value),
    [0, 5]
  )
})
