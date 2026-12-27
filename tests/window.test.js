import test from 'node:test'
import assert from 'node:assert/strict'
import { compileOutline, createMachine } from '../public/index.js'
import { dayNumber } from '../public/expr.js'
const use = (s) => {
  const source = compileOutline(s)
  assert.ok(source, s)
  const m = createMachine(source)
  function fill(fields) {
    for (const [k, v] of Object.entries(fields)) assert.ok(m.set(k, v), k)
  }
  const get = (kind) => m.view.find((v) => v.kind === kind)
  return {
    m,
    fill,
    get,
    write(fields) {
      fill(fields)
      return m.press(get('button').id)
    },
    rows: () => get('table').value,
    output: () => get('show').value,
  }
}
test('UTC-independent ordinal inverse handles leap rules, limits, years below 100 and weekends', () => {
  const r = use('날짜@ | show 결과=dateText(dayNumber(날짜))')
  const anchors = [
    '0001-01-01',
    '0004-02-29',
    '0099-12-31',
    '0100-03-01',
    '1582-10-13',
    '1900-03-01',
    '1969-12-31',
    '2000-02-29',
    '9999-12-31',
  ]
  for (const value of anchors) {
    r.fill({ 날짜: value })
    assert.equal(r.output(), value)
  }
  assert.equal(dayNumber('0001-01-01'), 1)
  assert.equal(dayNumber('9999-12-31'), 3652059)
  for (const arg of ['-1', '0', '1.1', '3652060', '"1"'])
    assert.equal(compileOutline('값# | show 결과=dateText(' + arg + ')'), null)
})
test('date filters are dynamic over all entered records and have no default clock', () => {
  const phases = ['day', 'week', 'month', 'year']
  for (const [i, p] of phases.entries()) {
    const r = use('일자@ 사유 금액# | during 일자 ' + p + ' 기준일 | sum 금액')
    for (const [일자, 금액] of [
      ['2023-12-31', 7],
      ['2024-01-01', 1],
      ['2024-01-07', 2],
      ['2024-01-08', 4],
      ['2024-02-01', 8],
    ])
      assert.ok(r.write({ 일자, 금액, 사유: '재료' }))
    assert.equal(r.output(), '—')
    assert.deepEqual(r.rows(), [])
    r.fill({ 기준일: '2024-01-01' })
    assert.equal(r.output(), [1, 3, 7, 15][i])
    r.fill({ 기준일: '2023-12-31' })
    assert.equal(r.output(), 7)
    r.fill({ 기준일: '2024-01-01' })
    assert.equal(r.output(), [1, 3, 7, 15][i])
    assert.equal(r.get('list').value.length, 5)
  }
})
test('a Monday-based week can cross an ISO calendar year and a leap day', () => {
  const r = use('날짜@ 지점 수치# | during 날짜 week 기준일 | by 지점 | sum 수치 | desc 수치')
  r.fill({ 기준일: '2025-01-01' })
  for (const [날짜, 지점, 수치] of [
    ['2024-12-29', 'A', 90],
    ['2024-12-30', 'A', 8],
    ['2025-01-05', 'B', 10],
    ['2025-01-06', 'B', 99],
    ['2024-02-29', 'C', 4],
  ])
    assert.ok(r.write({ 날짜, 지점, 수치 }))
  assert.deepEqual(r.rows(), [
    ['B', 10],
    ['A', 8],
  ])
  r.fill({ 기준일: '2024-03-01' })
  assert.deepEqual(r.rows(), [['C', 4]])
})
test('flag filters use conjunction before aggregation, preserve history and retain the original unique keys', () => {
  const r = use(
    '시설 점검일@ 확인! 운전가능! 회수# | unique 시설 점검일 | only 확인 운전가능 | during 점검일 month 기준일 | by 시설 | sum 회수 | gt 회수 하한=2 | asc 회수'
  )
  r.fill({ 기준일: '2028-02-01' })
  for (const [i, [시설, 확인, 운전가능, 회수]] of [
    ['A', false, true, 77],
    ['B', true, false, 99],
    ['C', true, true, 6],
    ['D', true, true, 2],
    ['B', true, true, 4],
  ].entries())
    assert.ok(r.write({ 시설, 확인, 운전가능, 회수, 점검일: '2028-02-0' + (i + 1) }))
  assert.equal(r.write({ 시설: 'A', 점검일: '2028-02-01' }), false)
  assert.deepEqual(r.rows(), [
    ['B', 4],
    ['C', 6],
  ])
  r.fill({ 하한: 1 })
  assert.deepEqual(r.rows(), [
    ['D', 2],
    ['B', 4],
    ['C', 6],
  ])
  assert.equal(r.get('list').value.length, 5)
})
test('a query rejects conflicting calendars, flag types and destructive selections', () => {
  for (const s of [
    '이름 상태 | only 상태',
    '이름 상태! | only 상태 상태',
    '이름 상태! | only 상태 | done',
    '이름 상태! | sum 상태',
    '날짜@ | during 날짜 hour 기준일',
    '날짜@ | during 날짜 week 날짜',
    '날짜@? | during 날짜 week 기준일',
    '날짜@ | during 누락 week 기준일',
    '가# | during 가 day 기준일',
    '날짜@ | during 날짜 week x | during 날짜 week y',
    '비용# 확인! | only 확인 | sum 비용 | remain 목표=0',
  ])
    assert.equal(compileOutline(s), null, s)
})
