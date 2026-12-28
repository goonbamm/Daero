import test from 'node:test'
import assert from 'node:assert/strict'
import { createRecordPlanner, designRecords } from 'realtime-genapp/records'
import { proposalFor } from '../public/schema.js'
import { check } from '../research/fields/check.js'

const options = { infer: true }
const rain = '비 오는 날에 내가 평균 몇 걸음이나 걸었을까?'
const expected = {
  op: 'mean',
  target: '걸음 수',
  where: [{ column: '날씨', cmp: '=', value: '비' }],
}

test('a modifier can imply a field and a measurement without changing SDK defaults', () => {
  assert.equal(designRecords(rain), null)
  const book = designRecords(rain, options)
  assert.deepEqual(book.query, expected)
  assert.deepEqual(book.interpretation, ['“비 오는 날에” → 날씨 = 비', '수치 항목 → 걸음 수'])
  assert.ok(Object.isFrozen(book.interpretation))
  assert.equal(check(expected, book.source, true).reason, null)
  const planner = createRecordPlanner('', options)
  const app = planner.planner(rain)
  assert.deepEqual(proposalFor(app), book)
  assert.equal(planner.guard(rain, app), true)
  assert.equal(planner.guard(rain + ' 5', app), false)
})

test('copied locations keep their role and mixed comparisons retain units', () => {
  for (const [text, column, value] of [
    ['대구로 가는 열차의 평균 소요 시간은?', '도착지', '대구'],
    ['부산에서 출발하는 기차의 최고 요금은?', '출발지', '부산'],
    ['가게에서 카드로 결제한 액수를 전부 더해 줘.', '결제 수단', '카드'],
  ]) {
    const book = designRecords(text, options)
    assert.deepEqual(book.query.where, [{ column, cmp: '=', value }])
    assert.equal(check(book.query, book.source, true).reason, null)
  }
  const book = designRecords('초록색 상자의 무게가 다섯 킬로그램 미만이면 몇 개야?', options)
  const query = {
    op: 'count',
    target: null,
    where: [
      { column: '색상', cmp: '=', value: '초록' },
      { column: '무게', cmp: '<', value: '5' },
    ],
  }
  assert.deepEqual(book.query, query)
  assert.ok(book.interpretation.includes('무게 단위 → 킬로그램'))
  assert.equal(check(query, book.source, true).reason, null)
})

test('the day counter cannot overwrite a numeric threshold', () => {
  for (const [text, value] of [
    ['3일', '3'],
    ['삼일', '3'],
    ['10일', '10'],
    ['23일', '23'],
  ]) {
    const parsed = designRecords('배송기간이 ' + text + ' 미만이면 평균 요금은', options)
    assert.deepEqual(parsed.query.where, [{ column: '배송기간', cmp: '<', value }])
    assert.ok(parsed.interpretation.includes('배송기간 단위 → 일'))
  }
})

test('a modifier alone does not license an unrelated operation', () => {
  for (const text of [
    '수요일에 택배가 오면 바로 알려 줘',
    '금요일에 내 계좌 잔액을 실시간으로 알려줘.',
    '오늘 비 오는 날에 알약을 몇 개 먹을까?',
    '거리가 2 이상인 곳 또는 조용한 곳의 이름을 알려 줘',
    '서울로 가는 기차는 지금 몇 시에 출발해?',
    '대전으로 가는 길 평균 속도는?',
  ])
    assert.equal(designRecords(text, options), null, text)
})
