import assert from 'node:assert/strict'
import test from 'node:test'
import { inferMotion } from '../public/motion.js'
import { createMachine } from '../public/program.js'

function scenario(goal) {
  const result = inferMotion(goal)
  assert.ok(result, goal)
  const app = createMachine(['app 이동', ...result.lines].join('\n'))
  return (values, expected, unit) => {
    const inputs = app.view.filter((v) => v.kind === 'num')
    assert.equal(inputs.length, values.length)
    for (const [i, item] of inputs.entries()) assert.ok(app.set(item.label, values[i]))
    const { label, value } = app.view.find((v) => v.kind === 'show')
    assert.match(label, unit)
    if (expected === null) assert.equal(value, '—')
    else assert.ok(Math.abs(value - expected) < 1e-6, value + ' vs ' + expected)
  }
}
test('average speed uses total distance and total time', () => {
  const equal = scenario('자전거 왕복 평균 속력이 얼마일까?')
  equal([15, 30], 20, /km\/h/)
  equal([18, 18], 18, /km\/h/)
  equal([18, 0], null, /km\/h/)
  scenario('경로를 세 구간으로 나눠 각 구간의 거리와 속도로 평균 속력을 구할래')(
    [20, 10, 30, 60, 40, 20],
    30,
    /km\/h/
  )
  scenario('두 구간의 속도와 주행 시간으로 평균 속도가 궁금해')([5, 2, 11, 1], 7, /km\/h/)
  scenario('세 구간에서 같은 시간씩 달렸을 때 평균 속력')([2, 4, 6], 4, /km\/h/)
  scenario('집까지 갔다 오는 왕복 소요 시간은 속도에 따라 몇 분일까?')([15, 15, 30], 90, /분/)
})

test('closing speeds change sign between approaching and catching up', () => {
  const meet = scenario('두 기차가 마주 달리면 언제 만날까요')
  meet([126, 60, 45], 1.2, /시간/)
  meet([100, 30, 10], 2.5, /시간/)
  const catchup = scenario('트럭을 따라잡으려면 몇 분 걸릴까')
  catchup([10, 80, 60], 30, /분/)
  catchup([10, 60, 80], null, /분/)
  catchup([10, 60, 60], null, /분/)
})

test('independent rates compose for production, combined flows and solo times', () => {
  scenario('세 팀이 동시에 제작하면 몇 시간 걸릴까')([500, 10, 40, 50], 5, /시간/)
  scenario('수도꼭지 두 개를 동시에 열면 물통을 채우는 데 몇 시간 걸릴까?')([70, 10, 25], 2, /시간/)
  scenario('급수와 배수를 동시에 할 때 채우려면 몇 분 걸려?')([70, 30, 10], 210, /분/)
  scenario('각자 혼자 걸리는 시간을 알면 두 명이서 같이 일할 때 얼마나 걸릴까?')([4, 12], 3, /시간/)
})

test('uniform movement can solve for each missing role with explicit scales', () => {
  scenario('속력과 거리를 알면 몇 분 걸릴까')([9, 3], 180, /분/)
  scenario('이동시간과 속력으로 얼마나 멀리 가는지 계산해줘')([8, 1.5], 12, /km/)
  scenario('이동 거리와 시간으로 평균 시속이 궁금해')([140, 2], 70, /km\/h/)
})
test('decline ambiguous directions, units, quantities and out-of-scope goals', () => {
  for (const goal of [
    '어제 왕복',
    '두 구간의 속도와',
    '서로 마주 달리면 어떤 지점에서 만날까?',
    '같은 방향으로 한 시간 늦게 출발해서 언제 따라잡을까',
    '시속 40으로 갔다 돌아오면 평균 속도가 궁금해',
    '한 시간씩 두 구간을 달리면 평균 속도는?',
    '다섯 구간을 달린 평균 속력',
    '왕복 평균 속도가 가장 빠른 날을 기록해 줘',
    '간격과 유량을 입력하면 결과가 필요해',
    '두 팀이 같이 일을 할 수 있나?',
    '커피 마시러 달려가자',
  ])
    assert.equal(inferMotion(goal), null, goal)
})

test('a fixed stop is not doubled with a return trip', () => {
  scenario('편도 거리와 속도를 알면 휴식까지 합쳐 왕복 몇 분이 걸릴까?')([40, 80, 15], 75, /분/)
})
