import assert from 'node:assert/strict'
import test from 'node:test'
import { compileOutline, createMachine, createSession, plan, designGoal } from '../public/index.js'
import { describeQuery, reviseQuery } from '../public/query.js'
import { summaries } from '../public/attributes.js'

const rows = (m) => m.view.find((v) => v.kind === 'table').value
function add(m, fields) {
  for (const [k, v] of Object.entries(fields)) m.set(k, v)
  assert.ok(m.press('추가'))
}

test('a single observation does not outrank a stable group, samples and changes remain editable', () => {
  const s = createSession()
  const request = '온실별로 습도가 가장 일정한 곳을 찾고 싶어'
  const d = s.begin().commit(request).design
  const m = createMachine(d.source)
  assert.equal(compileOutline(d.outline, m.title), plan(request)[0].source)
  assert.match(d.outline, /combine 변동폭=max:습도-min:습도/)
  const { descriptions, suggestions } = describeQuery(d)
  assert.match(descriptions.join(' '), /최댓값과 최솟값/)
  assert.match(descriptions.join(' '), /횟수 값이 최소 기록수 이상/)
  assert.ok(suggestions.includes('내림차순으로 바꿔 줘'))
  for (const [온실, 습도] of [
    ['B', 20],
    ['A', 10],
    ['C', 50],
    ['B', 17],
    ['A', 11],
  ])
    add(m, { 온실, 습도 })
  const a = ['A', 2, 10, 11, 1],
    b = ['B', 2, 17, 20, 3],
    c = ['C', 1, 50, 50, 0]
  assert.deepEqual(rows(m), [a, b])
  m.set('최소_기록수', 1)
  assert.deepEqual(rows(m), [c, a, b])
  m.set('최소_기록수', 2)
  const n = m.fork(s.begin().commit('내림차순으로 바꿔 줘').design.source)
  assert.deepEqual(rows(n), [b, a])
  add(n, { 온실: 'C', 습도: 42 })
  assert.deepEqual(rows(n), [['C', 2, 42, 50, 8], b, a])
  assert.ok(n.undo())
  assert.deepEqual(rows(n), [b, a])
})

test('sorting by a named reducer leaves the other summaries and their provenance intact', () => {
  const s = createSession()
  const first = s.begin().commit('측정반마다 염도의 최저와 최고, 평균을 비교하고 싶어').design
  const m = createMachine(first.source)
  assert.ok(describeQuery(first).suggestions.includes('평균이 높은 순으로 보여 줘'))
  for (const [측정반, 염도] of [
    ['A', 1],
    ['B', 6],
    ['A', 9],
  ])
    add(m, { 측정반, 염도 })
  const a = ['A', 1, 9, 5],
    b = ['B', 6, 6, 6]
  assert.deepEqual(rows(m), [a, b])
  const d = s.begin().commit('평균이 높은 순으로 보여 줘').design
  assert.match(d.outline, /desc mean:염도/)
  assert.match(describeQuery(d).descriptions.join(' '), /평균 염도 기준/)
  const n = m.fork(d.source)
  assert.deepEqual(rows(n), [b, a])
  const third = s.begin().commit('최댓값이 큰 순으로 정렬해줘').design
  assert.match(third.outline, /desc max:염도/)
  assert.deepEqual(rows(n.fork(third.source)), [a, b])
  assert.equal(
    reviseQuery('합계로 바꿔줘', plan('측정반마다 염도의 최저와 최고, 평균을 비교하고 싶어')),
    null
  )
})

test('unlisted dimensions, both word orders and a new unit do not require a field catalog', () => {
  for (const [request, expected] of [
    [
      '로스터마다 원두빛이 얼마나 들쭉날쭉한지 궁금해',
      '원두빛# | by 로스터 | count | min 원두빛 | max 원두빛 | combine 변동폭=max:원두빛-min:원두빛',
    ],
    [
      '조와 당번별로 유속의 변동폭이 큰 순서대로 보고 싶어.',
      'by 조 당번 | count | min 유속 | max 유속 | combine 변동폭=max:유속-min:유속 | ge count 최소_기록수=2 | desc 변동폭',
    ],
    ['가마별로 유약두께의 최댓값과 최솟값을 보고 싶어', 'by 가마 | max 유약두께 | min 유약두께'],
    [
      '축사별로 섭취량의 합계와 평균, 측정 횟수를 비교하고 싶어',
      'sum 섭취량 | mean 섭취량 | count',
    ],
    [
      '분광기별로 측정 횟수와 평균 광도를 한눈에 보고 싶어.',
      '분광기 광도# | by 분광기 | count | mean 광도',
    ],
    ['요청별로 처리시간이 가장 불안정한 곳은?', 'desc 변동폭'],
  ])
    assert.ok(designGoal(request)?.outline?.includes(expected), request)
})

test('qualified reducers can be filtered, divided and sorted without aliasing or guessing', () => {
  const base = '키 염도# | by 키 | min 염도 | max 염도'
  const m = createMachine(
    compileOutline(base + ' | combine 비=max:염도/min:염도 | ge min:염도 기준=2 | asc max:염도')
  )
  for (const [키, 염도] of [
    ['A', 6],
    ['B', 4],
    ['C', 1],
    ['B', 2],
    ['A', 3],
  ])
    add(m, { 키, 염도 })
  assert.deepEqual(rows(m), [
    ['B', 2, 4, 2],
    ['A', 3, 6, 2],
  ])
  assert.ok(m.view.some((v) => v.kind === 'section' && /최대 염도 ÷ 최소 염도/.test(v.label)))
  for (const bad of [
    'asc 염도',
    'desc mean:염도',
    'desc raw:키',
    'combine 차=염도-min:염도',
    'combine 차=min:염도-min:염도',
    'combine 차=max:염도-min:다른값',
    'ge min:염도:염도 기준=2',
    'meanRatio 비=max:염도/min:염도',
  ])
    assert.equal(compileOutline(base + ' | ' + bad), null, bad)
  const single = '키 염도# 양# | by 키 | sum 염도 | sum 양'
  for (const bad of [
    'asc 염도 sum:염도',
    'combine 비=sum:염도/염도',
    'meanRatio 비=sum:염도/sum:양',
  ])
    assert.equal(compileOutline(single + ' | ' + bad), null, bad)
})

test('the variation reading does not absorb additional conditions or different data types', () => {
  class Invalid {
    constructor() {
      assert.fail('incompatible request acquired a projection')
    }
  }
  for (const text of [
    '지역별로 날짜가 가장 일정한 곳을 알려줘',
    '노선별로 요금과 거리의 최저와 최고를 비교해 줘',
    '온실별로 습도가 일정한 날짜를 알려 줘',
    '온실별로 습도가 일정한 곳 중 3개만 찾아줘',
    '온실별로 습도의 표준편차가 작은 곳은?',
    '사람마다 나이의 최저와 최솟값을 알려 줘',
    '마을별로 땅값의 평균과 합계를 비교하고 송금해 줘',
    '개별로 체중의 변동폭이 작은 순서대로 자동 알림도 보내줘',
    '온실별로 습도가 일정한 곳과 온도가 낮은 곳을 찾아 줘',
    '창고별로 출고일의 최대와 최소를 비교하고 싶어',
  ])
    assert.equal(
      summaries({ text, raw: text.replaceAll(' ', ''), has: () => false }, Invalid),
      null,
      text
    )
})
