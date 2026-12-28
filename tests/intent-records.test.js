import assert from 'node:assert/strict'
import { test } from 'node:test'
import { inferQuery } from '../public/intent-records.js'
import { recordProgram } from '../public/field-engine.js'

function design(text) {
  const result = inferQuery(text)
  assert.ok(result, text)
  assert.ok(result.score > 0 && result.score <= 1)
  const compiled = recordProgram('', result.query, true)
  assert.ok(compiled)
  return compiled
}

test('Korean roles copy domain nouns and compose a text filter with an exclusive measurement', () => {
  const app = design(
    '우리 공방에서 가마가 동쪽이고 소성 온도가 1200도보다 높은 접시의 평균 두께는?'
  )
  assert.deepEqual(app.query, {
    op: 'mean',
    target: '두께',
    where: [
      { column: '가마', cmp: '=', value: '동쪽' },
      { column: '소성 온도', cmp: '>', value: '1200' },
    ],
  })
  const vm = app.machine
  for (const [kiln, temp, thickness] of [
    ['동쪽', 1200, 44],
    ['서쪽', 1205, 36],
    ['동쪽', 1205, 8],
    ['동쪽', 1210, 14],
  ]) {
    vm.set('입력_가마', kiln)
    vm.set('입력_소성_온도', temp)
    vm.set('입력_두께', thickness)
    assert.ok(vm.press('기록'))
  }
  const output = () => vm.view.find((x) => x.kind === 'show').value
  assert.equal(output(), 11)
  vm.set('일치_가마', '서쪽')
  assert.equal(output(), 36)
})

test('synthetic role transfer handles unknown fields, multiple predicates and spoken quantities', () => {
  const q = design(
    '내 꿀벌 일지 중에서 지역은 순천이고 등급이 특급인 벌통들의 채밀량을 다 더해 줘'
  ).query
  assert.equal(q.op, 'sum')
  assert.equal(q.target, '채밀량')
  assert.deepEqual(
    q.where.map((x) => x.value),
    ['순천', '특급']
  )
  const count = design(
    '최근 우리 동네에 온 손님들 중에 대기 시간이 십 분 넘는 사람은 몇 명이야?'
  ).query
  assert.deepEqual(count, {
    op: 'count',
    target: null,
    where: [{ column: '대기 시간', cmp: '>', value: '10' }],
  })
  const query = design(
    '공방에서 빚은 컵들 중 무게가 100g이 안 되는 컵들의 유약 이름을 알고 싶어'
  ).query
  assert.equal(query.op, 'list')
  assert.equal(query.target, '유약 이름')
  assert.equal(query.where[0].cmp, '<')
})

test('a tagged record must fit the one-result conjunctive grammar', () => {
  for (const text of [
    null,
    {},
    '',
    '아'.repeat(257),
    '무게가 5 이상 또는 수량이 3 이하면 평균 높이',
    '무게가 5 이상인 표본의 평균 높이\nnum x = 3',
    '지역이 해안인 물건 빼고 평균 가격',
    '지역이 해안인 물건의 가격 중 중앙값',
    '앱을 만들어 보고 싶어',
    '무게가 @0 이상인 표본의 평균 높이',
  ])
    assert.equal(inferQuery(text), null)
})
