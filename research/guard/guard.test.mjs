import { test } from 'node:test'
import assert from 'node:assert/strict'
import { requirements } from './requirements.mjs'
import { inspectPacket } from './verify.mjs'
import { repair, createGuard } from './planner.mjs'
import { createParallel } from '../parallel/planner.mjs'
import { decode, encode } from '../relations/codec.js'
import { grades } from '../execute/traces.mjs'
const g = createGuard()
const both =
  '매번 구역과 중량, 통과 여부를 기록할게. 통과한 것 중 10kg 이상인 건수만 구역별로 보고 싶어.'
const money =
  '회차마다 매출과 비용을 기록하고 매출에서 비용을 뺀 값이 100원 이상인 건의 합계를 알고 싶어.'
const range = '창문을 열 때마다 온도를 기록해서 11도 이상 24도 미만인 값의 평균을 알려줘.'
const outside = '카페마다 점수를 적으면 3점 미만이거나 8점 이상인 횟수를 카페별로 알려줘.'
const negative = '물류센터별로 금액과 정산 여부를 기록해. 정산되지 않은 금액만 합계로 알려줘.'
function change(text, reason, modify) {
  test('reject ' + reason, () => {
    const c = requirements(text)
    const { packet } = repair(text, c)
    assert.deepEqual(inspectPacket(packet, c), [])
    const slots = decode(packet)
    const row = (k) => slots.find(([op]) => op === k)
    const index = (k) => slots.indexOf(row(k))
    modify(row, index, slots)
    const issues = inspectPacket(encode(packet.title, slots), c)
    assert.ok(issues.includes(reason), JSON.stringify(issues))
  })
}
change(both, 'write:inputs', (r) => r('append').pop())
change(both, 'condition:yes', (r, i) => {
  r('where')[3] = i('ge')
})
change(both, 'condition:ge 10', (r) => {
  r('ge')[0] = 'gt'
})
change(both, 'condition:and', (r) => {
  r('and')[0] = 'or'
})
change(both, 'reduce:gCount', (r) => {
  r('gCount')[0] = 'gSum'
  r('gSum').push(1)
})
change(both, 'group:key', (r) => {
  r('gCount')[3] = 1
})
change(both, 'view:value', (r) => {
  r('table')[4] = 1
})
change(both, 'write:append', (r) => {
  r('append')[0] = 'upsert'
})
change(both, 'name:flag', (r) => {
  r('check')[1] = '다른여부'
})
change(money, 'condition:ge 100', (r) => {
  r('ge')[2] = 0
}) // correctly computed amount, wrong comparison wire
change(money, 'value:sub', (r) => {
  r('sub').splice(2, 2, 1, 0)
})
change(money, 'name:operand 매출', (r) => {
  r('num')[1] = '세액'
})
change(range, 'condition:lt 24', (r, i) => {
  r('mean')[2] = i('append')
}) // dead filter still exists
change(range, 'condition:ge 11', (r) => {
  r('const')[2] = 10
})
change(negative, 'condition:no', (r, i) => {
  r('where')[3] = i('check')
})
change(outside, 'condition:or', (r) => {
  r('or')[0] = 'and'
})
const run = (text, fields, output, rows, expected) => {
  test('execute and undo ' + text, () => {
    const { specs, checks, contract } = g.inspect(text)
    assert.equal(contract.scope, 'record')
    assert.deepEqual(checks.at(-1).issues, [])
    const check = grades(specs[0].source, {
      fields: fields.map((x) => [x, x]),
      output,
      rows,
      expected,
    })
    assert.ok(check.hit, JSON.stringify(check))
  })
}
run(
  both,
  ['text', 'num', 'check'],
  'table',
  [
    ['갑', 10, false],
    ['갑', 9, true],
    ['을', 10, true],
    ['을', 11, true],
    ['갑', 11, true],
  ],
  [
    [],
    [],
    [['을', 1]],
    [['을', 2]],
    [
      ['을', 2],
      ['갑', 1],
    ],
  ]
)
run(range, ['num'], 'show', [[11], [21], [24], [10], [13]], [11, 16, 16, 16, 15])
run(
  outside,
  ['text', 'num'],
  'table',
  [
    ['A', 3],
    ['B', 8],
    ['A', 2],
    ['B', 7],
    ['A', 9],
  ],
  [
    [],
    [['B', 1]],
    [
      ['A', 1],
      ['B', 1],
    ],
    [
      ['A', 1],
      ['B', 1],
    ],
    [
      ['A', 2],
      ['B', 1],
    ],
  ]
)
run(
  money,
  ['num', 'num'],
  'show',
  [
    [150, 51],
    [150, 50],
    [30, 40],
    [101, 0],
  ],
  [0, 100, 100, 201]
)
run(
  negative,
  ['text', 'num', 'check'],
  'table',
  [
    ['북', 4, true],
    ['북', 5, false],
    ['남', 7, false],
    ['북', 8, false],
  ],
  [
    [],
    [['북', 5]],
    [
      ['북', 5],
      ['남', 7],
    ],
    [
      ['북', 13],
      ['남', 7],
    ],
  ]
)
test('safe delegation for unsupported order and temporal scope', () => {
  const old = createParallel()
  for (const q of [
    '강습료 합계가 8만 원 이상인 강사 목록을 보여줘',
    '기부액은 단체별로 합산한 뒤 0원보다 적으면 0으로 잡아 줘',
    '이번 달 날짜별 기온 평균을 기록해',
    '할인 후 금액 합계와 평균을 기록해',
  ]) {
    assert.equal(g.inspect(q).path, 'parallel', q)
    assert.deepEqual(g(q), old(q))
  }
})
test('do not accept an unsupported action', () => {
  assert.equal(g('결제 금액 합계가 넘으면 푸시 알림 줘'), null)
  assert.equal(g('가'.repeat(650)), null)
})
test('read numeric questions as amounts', () => {
  const c = requirements('나무를 심을 때마다 수량을 적고 총 몇 그루 심었는지 보고 싶어')
  assert.equal(c.flag, null)
  assert.equal(c.numbers, 1)
})
