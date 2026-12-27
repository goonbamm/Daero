import { test } from 'node:test'
import assert from 'node:assert/strict'
import { describeQuery } from '../public/query.js'
import { proposalFor } from '../public/schema.js'
import { writeKey } from '../public/program.js'
import { plan, compileOutline, designGoal, createMachine } from '../public/index.js'

function generate(text) {
  const app = plan(text)?.[0]
  const outline = designGoal(text)?.outline
  assert.ok(outline, text)
  const m = createMachine(app.source)
  assert.equal(compileOutline(outline, m.title), app.source)
  return { m, outline }
}
function interact(m) {
  return {
    add(...values) {
      const fields = m.view.filter(
        (v) => ['num', 'text'].includes(v.kind) && !['상한', '하한'].includes(v.label)
      )
      assert.equal(fields.length, values.length)
      fields.forEach(({ label }, i) => m.set(label, values[i]))
      return m.press(m.view.find((v) => v.kind === 'button').id)
    },
    rows() {
      return m.view.find((v) => v.kind === 'table').value
    },
    remove(i) {
      return m.press(m.view.find((v) => v.kind === 'list').id, i)
    },
  }
}

test('a pooled rate can reverse the leader relative to the mean of individual rates', () => {
  const pooled = generate('노선별로 연료 합계 대비 거리 합계가 가장 긴 곳은?')
  const singles = generate('노선별로 연료 대비 거리의 평균이 가장 높은 곳은?')
  assert.match(pooled.outline, /combine .*거리\/연료/)
  assert.match(singles.outline, /let .*거리\/연료.*mean /)
  const a = interact(pooled.m),
    b = interact(singles.m)
  for (const row of [
    ['북', 1, 20],
    ['북', 9, 18],
    ['남', 2, 12],
  ]) {
    assert.ok(a.add(...row))
    assert.ok(b.add(...row))
  }
  assert.deepEqual(a.rows(), [
    ['남', 2, 12, 6],
    ['북', 10, 38, 3.8],
  ])
  assert.deepEqual(b.rows(), [
    ['북', 11],
    ['남', 6],
  ])
  a.remove(1)
  assert.equal(a.rows()[0][0], '북')
  pooled.m.undo()
  assert.equal(a.rows()[0][0], '남')
})

test('a zero denominator suppresses only an undefined result and the records stay editable', () => {
  const { m } = generate('어느 현장이 총 인원 대비 총 수확량이 가장 많지?')
  const a = interact(m)
  assert.ok(a.add('서쪽', 0, 20))
  assert.ok(a.add('동쪽', 3, 6))
  assert.deepEqual(a.rows(), [['동쪽', 3, 6, 2]])
  assert.ok(m.view.some((v) => v.kind === 'alert' && v.enabled && String(v.value).includes('분모')))
  assert.ok(a.add('서쪽', 5, 10))
  assert.deepEqual(a.rows(), [
    ['서쪽', 5, 30, 6],
    ['동쪽', 3, 6, 2],
  ])
  a.remove(2)
  assert.deepEqual(a.rows(), [['동쪽', 3, 6, 2]])
})

test('two keys, post-aggregation arithmetic, a strict constraint and order are independent', () => {
  const { m } = generate(
    '공장과 기계별로 전체 생산량을 전체 사용량으로 나눈 값이 7 미만인 것 중 가장 높은 건?'
  )
  const a = interact(m)
  for (const row of [
    ['가', '나 다', 12, 2],
    ['가 나', '다', 7, 1],
    ['가', '나 다', 9, 2],
    ['나', '다', 8, 2],
  ])
    assert.ok(a.add(...row))
  assert.deepEqual(a.rows(), [
    ['가', '나 다', 21, 4, 5.25],
    ['나', '다', 8, 2, 4],
  ])
  m.set('상한', 8)
  assert.deepEqual(a.rows()[0], ['가 나', '다', 7, 1, 7])
  const cost = interact(generate('구역마다 수익 합계에서 지출 합계를 뺀 값이 가장 적은 곳은?').m)
  assert.ok(cost.add('A', 100, 70))
  assert.ok(cost.add('B', 99, 115))
  assert.deepEqual(cost.rows()[0], ['B', 99, 115, -16])
})

test('the compiler requires two unambiguous numeric aggregates and a fresh output', () => {
  for (const outline of [
    '구역 금액# 기간# | sum 금액 | sum 기간 | combine 점수=금액/기간',
    '구역 금액# 기간# | by 구역 | sum 금액 | combine 점수=금액/기간',
    '구역 금액# 기간# | by 구역 | sum 금액 | mean 금액 | sum 기간 | combine 점수=금액/기간',
    '구역 금액# 기간# | by 구역 | sum 금액 | sum 기간 | combine 기간=금액/기간',
    '구역 금액# 기간# | by 구역 | sum 금액 | sum 기간 | combine 점수=금액**기간',
    '구역 금액# 기간# | by 구역 | sum 금액 | sum 기간 | combine 점수=금액/기간+1',
    '구역 금액# 기간# | by 구역 | sum 금액 | delta 기간 | combine 점수=금액/기간',
    '구역 금액# 기간@ | by 구역 | sum 금액 | latest 기간 | combine 점수=금액/기간',
    '구역 금액# | by 구역 | sum 금액 | count | combine count=금액/count',
    '구역 금액# | by 구역 | sum 금액 | count | combine 점수=금액/count | combine 점수2=count/금액',
  ])
    assert.equal(compileOutline(outline), null, outline)
})

test('the speaker can name a population and an outcome without describing an equation', () => {
  const { m } = generate('온실별로 심은 씨앗 중 싹이 난 비율이 가장 높은 곳은?')
  const a = interact(m)
  assert.deepEqual(
    m.view.filter((v) => v.kind === 'num').map((v) => v.label),
    ['심은_씨앗_수', '싹이_난_수']
  )
  for (const [n, k] of [
    [0, 0],
    [8, -1],
    [6, 7],
    [3.2, 2],
    [3, 1.5],
  ])
    assert.ok(!a.add('서쪽', n, k))
  assert.ok(a.add('서쪽', 2, 2))
  assert.ok(a.add('동쪽', 10, 3))
  assert.ok(a.add('서쪽', 18, 0))
  assert.deepEqual(a.rows(), [
    ['동쪽', 10, 3, 30],
    ['서쪽', 20, 2, 10],
  ])
  assert.ok(a.add('서쪽', 20, 20))
  assert.equal(a.rows()[0].at(-1), 55)
})

test('strict cutoffs use the population across all trials, even at a percentage boundary', () => {
  const { m } = generate('품종별 발아율이 14% 초과인 것 중 가장 높은 품종은?')
  const a = interact(m)
  assert.ok(a.add('A', 100, 14))
  assert.ok(a.add('B', 80, 12))
  assert.deepEqual(a.rows(), [['B', 80, 12, 15]])
  m.set('하한', 13)
  assert.deepEqual(a.rows(), [
    ['B', 80, 12, 15],
    ['A', 100, 14, 14],
  ])
})

test('scope errors do not create an unrequested pooled rate', () => {
  for (const q of [
    '농장별로 총 피스타치오 대비 총 좋은 껍질이 많이 나온 곳은?',
    '메뉴별로 총 원가 대비 총 원가가 제일 높은 건?',
    '어느 라인이 총 원가 대비 총 수익의 평균이 가장 높아?',
    '소재별로 생산량 합계 대비 반품수 합계가 가장 적고 가격이 가장 낮은 것은?',
    '온실별로 지난주에 심은 씨앗 중 싹이 난 비율이 가장 높은 곳은?',
    '온실별로 불량률이 0.3 미만인 경우만 알고 싶어.',
    '온실별로 발아율이 120% 이상인 곳이 있을까?',
  ]) {
    assert.doesNotMatch(designGoal(q)?.outline ?? '', /combine /, q)
  }
  assert.equal(
    compileOutline('키 값# 양# | by 키 | sum 양 | sum 값 | combine 계산=값+양*100'),
    null
  )
})

test('group metrics can use a weighted mean or difference without a new VM operation', () => {
  const open = (outline) => interact(createMachine(compileOutline(outline)))
  const weighted = open(
    '도시 평점# 인원# | require 인원>0 | let 가중합=평점*인원 | by 도시 | sum 가중합 | sum 인원 | combine 대표값=가중합/인원 | asc 대표값'
  )
  assert.ok(weighted.add('서부', 20, 2))
  assert.ok(weighted.add('서부', 40, 8))
  assert.deepEqual(weighted.rows(), [['서부', 360, 10, 36]])
  const workload = open(
    '장비 속도# 시간# | by 장비 | mean 속도 | max 시간 | combine 가상거리=속도*시간'
  )
  workload.add('G', 20, 2)
  workload.add('G', 40, 10)
  assert.deepEqual(workload.rows(), [['G', 30, 10, 300]])
})

test('a spoken change of aggregation moves the leader while preserving observations and undo', () => {
  const first = plan('어느 직조기가 총 실타래 대비 총 직물량이 가장 많아?')
  const prompt = describeQuery(proposalFor(first)).suggestions.find((s) => s.includes('평균'))
  const m = createMachine(first[0].source)
  const a = interact(m)
  for (const row of [
    ['A', 1, 10],
    ['A', 9, 0],
    ['B', 2, 6],
    ['C', 0, 9],
  ])
    assert.ok(a.add(...row))
  assert.deepEqual(a.rows(), [
    ['B', 2, 6, 3],
    ['A', 10, 10, 1],
  ])
  const alt = plan(prompt, first)
  assert.match(proposalFor(alt).outline, /meanRatio /)
  assert.equal(writeKey(first[0].source, true), writeKey(alt[0].source, true))
  const changed = m.fork(alt[0].source)
  assert.deepEqual(interact(changed).rows(), [
    ['A', 10, 10, 5],
    ['B', 2, 6, 3],
  ])
  assert.ok(
    changed.view.some(
      (v) => v.kind === 'alert' && v.enabled && String(v.value).includes('개별 기록')
    )
  )
  assert.equal(a.rows()[0][0], 'B')
  const merged = plan(
    describeQuery(proposalFor(alt)).suggestions.find((s) => s.includes('합계')),
    alt
  )
  assert.equal(merged[0].source, first[0].source)
  const restored = changed.fork(merged[0].source)
  assert.deepEqual(interact(restored).rows(), a.rows())
  assert.ok(restored.undo())
  assert.ok(!restored.view.some((v) => v.kind === 'alert' && v.enabled))
})

test('mean ratios respect the selected columns, dates and disabled fields', () => {
  const source = compileOutline(
    '팀 날짜@ 전체# 성공# 적용! | by 팀 | sum 성공 | sum 전체 | during 날짜 month 기준일 | only 적용 | meanRatio 기록평균=성공/전체*100 | desc 기록평균'
  )
  assert.ok(source)
  const m = createMachine(source)
  m.set('기준일', '2030-05-21')
  m.set('팀', 'A')
  for (const [date, n, k, f] of [
    ['2030-05-12', 10, 2, true],
    ['2030-05-13', 4, 4, true],
    ['2030-05-19', 0, 7, true],
    ['2030-05-04', 1, 0, false],
    ['2030-04-12', 2, 1, true],
  ]) {
    m.set('날짜', date)
    m.set('전체', n)
    m.set('성공', k)
    m.set('적용', f)
    assert.ok(m.press('추가'))
  }
  assert.deepEqual(interact(m).rows(), [['A', 13, 14, 60]])
  m.set('기준일', '2030-04-02')
  assert.deepEqual(interact(m).rows(), [['A', 1, 2, 50]])
  assert.ok(!m.view.some((v) => v.kind === 'alert' && v.enabled))
  for (const q of [
    '집단 총액# 시간# | by 집단 | sum 총액 | mean 시간 | meanRatio 결과=총액/시간',
    '집단 총액# 시간# | by 집단 | sum 총액 | sum 시간 | meanRatio 결과=총액+시간',
  ])
    assert.equal(compileOutline(q), null)
})
