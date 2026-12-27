import test from 'node:test'
import assert from 'node:assert/strict'
import { bindAmounts } from '../public/amounts.js'
import { quantities } from '../public/ground.js'
import { plan, createMachine, designGoal } from '../public/index.js'
function use(text) {
  const [p] = plan(text) ?? []
  assert.equal(p?.type, 'program', text)
  const design = designGoal(text)
  assert.equal(design.source, p.source)
  const machine = createMachine(p.source)
  const node = (kind, pattern) => machine.view.find((v) => v.kind === kind && pattern.test(v.label))
  const number = (pattern) => node('num', pattern)?.value
  const set = (name, value) => machine.set(name, value)
  const output = (pattern) => node('show', pattern)?.value
  const save = () => machine.press(node('button', /추가/).id)
  return { number, save, output, set, design, machine }
}
test('two currencies with insufficient context do not get assigned by position', () => {
  const money = [
    ['capital', 'money'],
    ['recurring', 'money'],
  ]
  for (const text of ['32만 원, 4만 원', '5만 원', '10만 원 5만 원 2만 원', '30달러', '50명']) {
    assert.equal(bindAmounts(quantities(text), money), null, text)
  }
  for (const text of ['4천 원씩 모아서 목표 32만원', '목표액은 32만 원, 매달 4천 원']) {
    const map = bindAmounts(quantities(text), money)
    assert.equal(map.get('capital'), 320000)
    assert.equal(map.get('recurring'), 4000)
  }
})
test('distinguish a time to a target from a contribution ledger and never fabricate a deposit', () => {
  for (const t of [
    '저축 목표로 87만 원을 모으려고 매월 7만 원씩 저축하면 몇 달이 걸릴까?',
    '월마다 7만 원씩 저축할 때 87만 원을 목표로 하면 몇 개월 걸릴까?',
  ]) {
    const r = use(t)
    assert.deepEqual(r.design.examples, [])
    assert.equal(r.output(/개월/), 13)
    r.set('매달_저축액', 30000)
    assert.equal(r.output(/개월/), 29)
    r.set('매달_저축액', 0)
    assert.equal(r.output(/개월/), '—')
  }
  for (const t of [
    '매달 12만 원씩 넣을 건데 목표 98만 원까지 얼마나 더 필요해?',
    '목표 98만 원까지 저축할 때 매달 12만 원씩 모으고 있는데 얼마나 더 필요할까?',
  ]) {
    const r = use(t)
    assert.deepEqual(r.design.examples, [])
    assert.equal(r.number(/저축액/), 120000)
    assert.equal(r.output(/남은/), 980000)
    assert.ok(r.save())
    assert.equal(r.output(/남은/), 860000)
    r.set('저축액_원', 30000)
    assert.ok(r.save())
    assert.equal(r.output(/남은/), 830000)
  }
})
test('a one-off fee and per-item price have distinct bindings', () => {
  const r = use('배송비 3200원 포함한 개당 5000원인 커피 4잔의 총 결제 금액이 궁금해')
  assert.deepEqual(r.design.examples, [])
  assert.equal(r.output(/총/), 23200)
  r.set('수량', 2)
  assert.equal(r.output(/총/), 13200)
  r.set('수량', 1.5)
  assert.equal(r.output(/총/), '—')
  const other = use('화분 다섯 개를 주문하는데 개당 가격과 배송비 포함하면 총 얼마일까?')
  assert.equal(other.number(/수량/), 5)
  assert.deepEqual(other.design.examples, ['개당_가격', '배송비_원'])
})
test('forward and inverse rate changes use independent units', () => {
  const r = use('입장권 가격이 15퍼센트 인상되면 새로운 가격이 얼마일까?')
  assert.equal(r.number(/인상률/), 15)
  r.set('기존_가격', 20000)
  assert.ok(Math.abs(r.output(/인상후/) - 23000) < 0.0001)
  const i = use('10만원에서 12만원으로 올라갔는데 몇 퍼센트지?')
  assert.deepEqual(i.design.examples, [])
  assert.equal(i.output(/퍼센트/), 20)
  i.set('현재_금액', 85000)
  assert.equal(i.output(/퍼센트/), -15)
  i.set('이전_금액', 0)
  assert.equal(i.output(/퍼센트/), '—')
  assert.equal(
    use('작년 30만원에서 올해 24만원으로 내렸는데 몇 퍼센트나 내렸지?').output(/퍼센트/),
    -20
  )
})
test('roles remain distinct under Korean inflections and word boundaries', () => {
  assert.match(use('매번 돈을 썼을 때 총합이 알고 싶어').design.outline, /지출액/)
  assert.match(use('팀 회비를 낸 사람이 누구인지 구분해야 해').design.outline, /회원.*done/)
  assert.match(
    use('공연 수익을 친구와 정산하려는데 누가 얼마를 냈는지 모르겠어').design.outline,
    /roster/
  )
  assert.match(use('가족 모임에 누가 올지 일정을 정리하고 싶어').design.outline, /참여자/)
  assert.match(
    use('농구부 각 사람의 평균 점수가 제일 높은 사람을 알려줘').design.outline,
    /by 사람.*mean 점수.*desc/
  )
})
