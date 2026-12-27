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

test('repeat lengths, doubling only a return trip, with a stable preview', () => {
  const partial = '수영장 레인이 몇 미터인지랑 몇 번 왕복했는지'
  const complete = partial + '로 내가 총 몇 km 수영했는지 알고 싶어.'
  for (const goal of [partial, complete]) {
    const swim = scenario(goal)
    swim([25, 12], 0.6, /km$/)
    swim([50, 0], 0, /km$/)
    swim([50, 1.5], null, /km$/)
  }
  scenario('트랙 한 바퀴가 몇 미터인지랑 바퀴 수로 총 몇 km를 뛴 걸까')([400, 7], 2.8, /km$/)
  scenario('보폭이랑 걸음 수로 총 몇 미터를 걸었나')([75, 1200], 900, /m$/)
  scenario('집에서 회사까지 편도 거리와 출근 일수로 총 왕복 거리가 궁금해')([7, 5], 70, /km$/)
})

test('uniform travel time can appear early and changes scale with the requested unit', () => {
  const text = '달릴 거리랑 평균 속도를 알면'
  scenario(text)([12, 8], 1.5, /h$/)
  scenario(text + ' 몇 분 걸리지')([12, 8], 90, /분$/)
  scenario('이동 거리가 몇 미터인지와 초속으로 몇 초 걸릴까')([240, 6], 40, /초$/)
  scenario('시속과 이동 시간으로 몇 미터 이동했는지 알려 줘')([5, 1.5], 7500, /m$/)
  scenario('달린 거리와 걸린 시간으로 평균 속도는')([9, 1.5], 6, /km\/h/)
  scenario('러닝 평균 페이스가 얼마일까')([10, 53], 5.3, /분\/km/)
  scenario('달린 거리와 걸린 시간으로 킬로미터당 평균 페이스 계산해줘')([5, 32], 6.4, /분\/km/)
  scenario('마라톤 거리와 페이스로 몇 시간 걸릴까')([30, 6], 3, /시간/)
  for (const goal of [
    '400미터 트랙을 몇 바퀴 달렸는지로 거리를 알려줘',
    '수영장 레인을 두 번 왕복한 거리',
    '시속 오십으로 달리면 거리에 따라 몇 시간 걸릴까',
  ])
    assert.equal(inferMotion(goal), null)
})

test('the unit of a spoken velocity is separate from the route and result scales', () => {
  const start = '집에서 역까지 몇 미터인지랑 분당 몇 미터씩 걷는지'
  for (const goal of [start, start + ' 알면 걸어서 몇 분 걸려?']) {
    const walk = scenario(goal)
    walk([550, 50], 11, /분$/)
    walk([550, 0], null, /분$/)
    walk([840, 80], 10.5, /분$/)
  }
  scenario('달릴 거리는 km이고 한 분에 몇 미터 가는지 알면 몇 분 걸릴까')([2.4, 120], 20, /분$/)
  scenario('1초에 몇 m 움직이는지로 코스 거리 몇 미터를 달릴 때 몇 분 걸리나')([720, 4], 3, /분$/)
  scenario('분속 몇 미터로 걷는지 알면 몇 km를 몇 분에 걸을 수 있지')([1.2, 80], 15, /분$/)
  scenario('거리와 걷는 속도 m/min으로 걸리는 시간')([900, 60], 15, /분$/)
  scenario('편도 거리가 몇 미터인지와 시간당 몇 km 가는지로 왕복 몇 분 걸릴까')(
    [1500, 6],
    30,
    /분$/
  )
  scenario('걸은 거리와 걸린 시간으로 분당 몇 미터 걸었을까')([900, 12], 75, /m\/min$/)
  scenario('분당 몇 미터씩 걸을 때 몇 분 동안 걸어서 몇 km 갔는지')([80, 20], 1.6, /km$/)
  for (const text of [
    '분당 60미터로 걸으면 거리가 몇 미터일 때 몇 분 걸릴까',
    '분당 몇 미터를 출력하는 기계의 소요시간',
    '가게까지 미터로 거리를 알고 두 분에 몇 미터씩 걸어서 몇 분 걸릴까',
  ])
    assert.equal(inferMotion(text), null, text)
})

test('alternative journeys use differences of travel times with the same length', () => {
  const early = '집에서 회사까지 몇 킬로인지 알고 자전거랑 버스의 평균 시속도 알아'
  const bike = scenario(early + '. 버스로 가면 자전거보다 몇 분 빨라?')
  scenario(early)([12, 15, 40], 30, /차이.*분/)
  bike([12, 15, 40], 30, /차이.*분/)
  bike([12, 40, 15], -30, /차이.*분/)
  bike([12, 0, 15], null, /차이.*분/)
  scenario('같은 코스에서 두 가지 속력으로 이동할 때 몇 초 차이 날까')([1, 10, 15], 120, /차이.*초/)
  scenario('같은 거리에서 걷는 속도랑 자전거 속도로 걸리는 시간 비교')([3, 5, 15], 24, /차이.*분/)
})

test('a remaining length may contain fractional kilometres', () => {
  const text = '목표 시간과 지금까지 달린 시간, 남은 거리로 '
  scenario(text + '필요한 페이스를 알려줘')([60, 25, 7.5], 35 / 7.5, /분\/km$/)
  scenario(text + '평균 시속이 얼마나 되어야 할까')([60, 25, 7], 12, /km\/h$/)
  scenario(text + '몇 초씩 뛰어야 할까')([45, 0, 10], 270, /초\/km$/)
  scenario(text + '필요한 페이스를 알려줘')([45, 46, 2], null, /분\/km$/)
})
