import assert from 'node:assert/strict'
import { test } from 'node:test'
import { plan, designGoal, compileOutline, createMachine } from '../public/index.js'

function from(sentence) {
  const design = designGoal(sentence)
  const spec = plan(sentence)?.[0]
  assert.equal(spec?.type, 'program')
  assert.ok(design?.outline, sentence)
  const m = createMachine(spec.source)
  assert.equal(compileOutline(design.outline, m.title), spec.source)
  const press = () => m.press(m.view.find((v) => v.kind === 'button').id)
  return {
    outline: design.outline,
    examples: design.examples,
    press,
    fill: (values) => {
      for (const [key, v] of Object.entries(values)) assert.ok(m.set(key, v), key)
    },
    table: () => m.view.find((v) => v.kind === 'table')?.value,
  }
}

test('combine multiple operations from a sentence then aggregate, without changing precedence', () => {
  const app = from(
    '현장별로 매출과 후원금을 더하고 경비를 뺀 뒤 참여자 수로 나눈 값의 합계가 가장 큰 곳은?'
  )
  app.fill({ 현장: '영동', 매출: 22, 후원금: 8, 경비: 6, 참여자수: 0 })
  assert.equal(app.press(), false)
  app.fill({ 참여자수: 2 })
  assert.ok(app.press())
  app.fill({ 현장: '연수', 매출: 41, 후원금: 7, 경비: 3, 참여자수: 3 })
  assert.ok(app.press())
  assert.deepEqual(app.table(), [
    ['연수', 15],
    ['영동', 12],
  ])
  app.fill({ 현장: '영동', 매출: 16, 후원금: 7, 경비: 3, 참여자수: 4 })
  assert.ok(app.press())
  // Sum of unit values. The ratio of the sums would be 44/6.
  assert.deepEqual(app.table(), [
    ['영동', 17],
    ['연수', 15],
  ])
})
test('group and preserve invisible observations through changing boundaries', () => {
  const app = from(
    '매장별로 판매액에서 부대비용을 뺀 값을 방문자수로 나눈 값의 평균이 24 미만인 매장 중 가장 큰 곳을 찾고 싶어'
  )
  assert.deepEqual(app.examples, ['판매액', '부대비용', '방문자수'])
  for (const [매장, 판매액, 부대비용, 방문자수] of [
    ['북부', 45, 5, 2],
    ['남부', 78, 6, 3],
    ['동부', 28, 10, 2],
  ]) {
    app.fill({ 매장, 판매액, 부대비용, 방문자수 })
    assert.ok(app.press())
  }
  assert.deepEqual(app.table(), [
    ['북부', 20],
    ['동부', 9],
  ])
  app.fill({ 상한: 2 })
  assert.deepEqual(app.table(), [])
  app.fill({ 매장: '동부', 판매액: 82, 부대비용: 4, 방문자수: 2 })
  assert.ok(app.press())
  app.fill({ 상한: 25 })
  assert.deepEqual(app.table(), [
    ['남부', 24],
    ['동부', 24],
    ['북부', 20],
  ])
})
test('double grouping, identity, daily guard, maximum, comparison and direction are independent', () => {
  const a = from(
    '지역과 어장별로 같은 날 중복 없이 어획량에서 방류량을 빼고 인원수로 나눈 값의 최댓값이 30 초과인 곳 중 가장 높은 곳은?'
  )
  const daily = (지역, 어장, 어획량, 날짜 = '2032-03-20') => {
    a.fill({ 지역, 어장, 날짜, 어획량, 방류량: 1, 인원수: 2 })
    return a.press()
  }
  assert.ok(daily('동', 'A', 61))
  assert.ok(!daily('동', 'A', 101))
  assert.ok(daily('서', 'A', 67))
  assert.ok(daily('서', 'B', 71))
  assert.ok(daily('서', 'A', 11, '2032-03-21'))
  assert.deepEqual(a.table(), [
    ['서', 'B', 35],
    ['서', 'A', 33],
  ])
  a.fill({ 하한: 29 })
  assert.deepEqual(a.table().at(-1), ['동', 'A', 30])
})
test('products, absolute differences and ratios keep measure names without an app registry', () => {
  const p = from('지점별로 쓴 시간과 사람 수를 곱한 값의 평균이 가장 낮은 곳을 찾아줘')
  p.fill({ 지점: '부산', 시간: 5, 사람수: 7 })
  assert.ok(p.press())
  assert.deepEqual(p.table(), [['부산', 35]])
  const m = from('관측소별로 외기와 내기의 절대 차이의 최솟값이 3 이하인 것 중 가장 작은 건?')
  for (const [외기, 내기] of [
    [15, 20],
    [20, 17],
    [20, 26],
  ]) {
    m.fill({ 관측소: '바다', 외기, 내기 })
    assert.ok(m.press())
  }
  assert.deepEqual(m.table(), [['바다', 3]])
  const r = from('하천별로 유속 대비 질량의 평균이 12 이상인 구간 중에서 가장 낮은 곳을 알려 줘')
  r.fill({ 하천: '동강', 유속: 4, 질량: 48 })
  assert.ok(r.press())
  assert.deepEqual(r.table(), [['동강', 12]])
})
