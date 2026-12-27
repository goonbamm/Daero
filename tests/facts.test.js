import test from 'node:test'
import assert from 'node:assert/strict'
import { createMachine, designGoal, plan } from '../public/index.js'
import { amountsIn, missingAmounts, normalizeWon, trailingHypothesis } from '../public/ground.js'
import { equationProgram } from '../equation-model.js'

const make = (text) => createMachine(plan(text)[0].source)

test('scaled amounts stay intact across multiple mixed-unit utterances', () => {
  for (const [before, after, values] of [
    ['6개월에 212만 원을 모아야겠어', '6개월에 2120000원을 모아야겠어', [2120000]],
    [
      '4만 5천 원으로 20일 동안 6만 3천 원을 9천원씩',
      '45000원으로 20일 동안 63000원을 9000원씩',
      [45000, 63000, 9000],
    ],
    ['45.5만 원과 1,200만 원', '455000원과 12000000원', [455000, 12000000]],
    ['2만원, $38 and 24 euros', '20000원, $38 and 24 euros', [20000, 38]],
    ['총 20만 걸음과 15개', '총 20만 걸음과 15개', []],
  ]) {
    assert.equal(normalizeWon(before), after)
    assert.equal(normalizeWon(after), after)
    assert.deepEqual(amountsIn(before), values)
    assert.deepEqual(amountsIn(after), values)
  }
  assert.equal(normalizeWon('9'.repeat(500) + '만 원'), '9'.repeat(500) + '만 원')
  assert.deepEqual(amountsIn('900000000000000원'), [])
})

test('an amount in a caption, title, substring or quoted text is not a numeric fact', () => {
  const source =
    'app 45100\nsection 45100\nnum item45100 = 145100\nshow 45100 = 25\ntext note = "45100"\nshow Extra = 45100.25'
  assert.deepEqual(missingAmounts([45100, 25, 45100.25], source), [45100])
  assert.deepEqual(missingAmounts([45100], source + '\nshow Cost = 45100*item45100'), [])
})

test('new inflections preserve the stated horizon and spending limit', () => {
  for (const [text, goal, months] of [
    ['관련 자금 6개월에 212만 원을 모아야겠어.', 2120000, 6],
    ['두 달에 35만 원을 모으려고요.', 350000, 2],
  ]) {
    const m = make(text)
    assert.equal(m.read('목표_원'), goal)
    assert.equal(m.read('남은개월'), months)
    assert.ok(m.set('금액_원', 7000))
    assert.ok(m.press('저축'))
    assert.equal(m.read('gap'), goal - 7000)
  }
  assert.equal(make('편의점 간식에 한 달에 8만 6천 원 이상 안 쓰려고 해.').read('한도_원'), 86000)
  assert.notEqual(plan('2개월')?.[0]?.type, 'counter')
  assert.equal(plan('2개')[0].type, 'counter')
})

test('infer a missing physical relation and expose its assumptions as sample fields', () => {
  const vessel = '반지름이 5cm, 높이가 7cm인 원기둥 모양 통에는 물이 얼마나 들어갈까?'
  assert.deepEqual(designGoal(vessel).examples, [])
  const m = make(vessel)
  assert.equal(m.read('부피'), Math.PI * 25 * 7)
  m.set('반지름', 4)
  assert.equal(m.read('부피'), Math.PI * 16 * 7)
  assert.equal(designGoal(vessel.replace('7cm', '7m')), null)
  const order = make('How much will I make if I sell 95 orchids for $23 each?')
  assert.equal(order.read('Amount'), 95 * 23)
  order.set('Price_per_item', 12)
  assert.equal(order.read('Amount'), 95 * 12)
  const question = 'How much energy will a production line need for 271 toys?'
  assert.deepEqual(designGoal(question).examples, ['Items_per_hour', 'Power_W'])
  const factory = make(question)
  factory.set('Items_per_hour', 2)
  factory.set('Power_W', 7)
  assert.equal(factory.read('Energy_Wh'), (271 / 2) * 7)
  const cone = make('원뿔 모양 틀 하나에 들어가는 재료의 무게가 궁금해.')
  cone.set('부피당_질량', 3)
  assert.ok(Math.abs(cone.read('무게') - Math.PI * 20) < 1e-8)
})

test('only unique untransformed quantities are promoted to editable controls in a sketch', () => {
  const formula = (goal, expr) => equationProgram(goal, expr, { editable: true })
  const app = formula('How much energy for 429 lamps?', 'energy_per_lamp * 429')
  const m = createMachine(app.source)
  assert.equal(m.read('Given'), 429)
  m.set('energy_per_lamp', 2)
  m.set('Given', 7)
  assert.equal(m.view.at(-1).value, 14)
  const second = createMachine(formula('How many if each holds 35 items?', 'ceil(total/35)').source)
  second.set('Given', 0)
  assert.equal(second.view.find((r) => r.kind === 'show').value, '—')
  assert.equal(second.view.at(-1).enabled, true)
  assert.equal(formula('How much energy for 429 lamps?', 'energy * 42'), null)
  assert.doesNotMatch(formula('I need a 15% discount', 'price * 0.85').source, /num Given/)
  assert.doesNotMatch(formula('The cart costs $20', '(20*x) - 20').source, /num Given/)
  assert.equal(formula('Calculate the sum', '2+3'), null)
})

test('an unrecognized short correction can be held only with unchanged numbers and matching context', () => {
  assert.equal(trailingHypothesis('우리 모음에 몇 개 팔아야', '우리 모임에 몇 개 팔아'), true)
  assert.equal(trailingHypothesis('우리 모음에 3개 팔아야', '우리 모임에 4개 팔아'), false)
  assert.equal(trailingHypothesis('우리 모두에게 기념품을', '우리 모두에게 기념품을 줘'), false)
  assert.equal(trailingHypothesis('우리 같이 취소해 볼까', '우리 같이 취소해 볼'), false)
  assert.equal(trailingHypothesis('우리 모두에게 기념품을', '너는 모두에게 기념품'), false)
})

test('weighted distribution uses an editable roster and conserves totals after revisions', () => {
  const q = '행사 보너스 31501원을 일한 시간에 따라 나눠 갖고 싶어'
  const m = make(q)
  assert.deepEqual(designGoal(q).examples, ['시간'])
  const add = (person, hours) => {
    m.set('이름', person)
    m.set('시간', hours)
    return m.press('추가')
  }
  assert.ok(add('민', 2))
  assert.equal(add('민', 7), false)
  assert.equal(add('수', 0), false)
  assert.ok(add('수', 1))
  assert.deepEqual(m.read('amounts'), [21001, 10500])
  m.set('총액', 93)
  assert.deepEqual(m.read('amounts'), [62, 31])
  const list = m.view.find((row) => row.kind === 'list')
  assert.ok(m.press(list.id, 0))
  assert.deepEqual(m.read('amounts'), [93])
  assert.ok(m.undo())
  assert.deepEqual(m.read('amounts'), [62, 31])
  for (let i = 2; i < 64; i++) assert.ok(add('멤버 ' + i, i))
  assert.equal(add('마지막', 2), false)
  assert.equal(
    m.read('amounts').reduce((a, b) => a + b),
    93
  )
  const other = make('Distribute $375 by points')
  assert.equal(other.read('Pool'), 375)
  assert.equal(other.read('Weight'), 1)
  assert.equal(plan('Split $30 in proportion to 5 weights')?.[0]?.type, undefined)
  assert.equal(plan('split 12000 among 3 people')[0].type, 'split')
})
