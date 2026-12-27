import assert from 'node:assert/strict'
import test from 'node:test'
import { compileOutline, createMachine, isProgram, valid } from '../public/index.js'

function open(code) {
  const source = compileOutline(code, 'Study')
  assert.ok(isProgram(source), code)
  assert.ok(valid([{ type: 'program', source }]))
  const m = createMachine(source)
  const of = (kind) => m.view.filter((v) => v.kind === kind)
  const write = (fields) => {
    for (const [name, value] of Object.entries(fields)) m.set(name, value)
  }
  const act = (fields, k = 0) => {
    write(fields)
    return m.press(of('button')[k].id)
  }
  const rows = (n = 0) => of('table')[n].value
  return { m, of, write, act, rows }
}

test('the same column can participate in grouping, uniqueness and a computed value', () => {
  const program =
    '온실 측정일@ 원액# 물# | require 물>0 | let 농축비=원액/물 | unique 온실 측정일 | by 온실 | mean 농축비 | desc 농축비'
  const { m, of, act, rows } = open(program)
  assert.ok(act({ 온실: '유리', 측정일: '2030-01-05', 원액: 4, 물: 2 }))
  assert.equal(act({ 온실: '유리', 원액: 91 }), false)
  assert.ok(of('alert').some((v) => v.enabled))
  assert.equal(act({ 온실: '흙', 물: 0 }), false)
  assert.ok(act({ 온실: '흙', 원액: 9, 물: 3 }))
  assert.ok(act({ 온실: '유리', 측정일: '2030-01-06', 원액: 20, 물: 2 }))
  assert.equal(rows().length, 2)
  assert.equal(rows()[0][0], '유리')
  assert.ok(rows()[0].includes(6))
  assert.equal(rows()[1][0], '흙')
  assert.ok(rows()[1].includes(3))
  const history = of('list').find((v) => v.interactive)
  m.press(history.id, 2)
  assert.equal(rows()[0][0], '흙')
  m.undo()
  assert.equal(rows()[0][0], '유리')
})

test('event order is stable and the selected key closes the right underlying row', () => {
  const { of, act, m } = open('품종 날짜@ 담당자 | asc 날짜 | done')
  const owner = '도담'
  for (const [name, date] of [
    ['A', '2028-03-01'],
    ['B', '2028-02-29'],
    ['C', '2028-03-01'],
  ])
    assert.ok(act({ 품종: name, 날짜: date, 담당자: owner }))
  const active = () => of('list').find((v) => v.interactive)
  const keys = () => active().value.map((r) => JSON.stringify(r).match(/[ABC]/)?.[0])
  assert.deepEqual(keys(), ['B', 'A', 'C'])
  m.press(active().id, 0)
  assert.deepEqual(keys(), ['A', 'C'])
  m.undo()
  assert.deepEqual(keys(), ['B', 'A', 'C'])
})

test('live cutoffs can filter a derived metric and change without re-entering rows', () => {
  const { of, act, write } = open(
    '경로 이동비# 회비# 거리# | let 원가=이동비+회비 | le 원가 한도=40 | desc 거리'
  )
  for (const [key, cost, fee, length] of [
    ['A', 10, 9, 200],
    ['B', 20, 20, 400],
    ['C', 22, 19, 500],
  ])
    assert.ok(act({ 경로: key, 이동비: cost, 회비: fee, 거리: length }))
  const first = () => of('table')[0].value[0]?.[0]
  assert.equal(first(), 'B')
  write({ 한도: 41 })
  assert.equal(first(), 'C')
  write({ 한도: 39 })
  assert.equal(first(), 'A')
  write({ 한도: 0 })
  assert.equal(first(), undefined)
})

test('calendar and scalar expressions remain editable without generating a table', () => {
  const { of, write } = open(
    '입장일@ 퇴장일@ 숙박료# | require 퇴장일!=""&&입장일!="" | show 예상액=(dayNumber(퇴장일)-dayNumber(입장일))*숙박료'
  )
  assert.equal(of('table').length, 0)
  write({ 입장일: '2024-02-28', 퇴장일: '2024-03-02', 숙박료: 26000 })
  assert.equal(of('show')[0].value, 78000)
  write({ 퇴장일: '2024-03-03' })
  assert.equal(of('show')[0].value, 104000)
  write({ 퇴장일: '' })
  assert.notEqual(typeof of('show')[0].value, 'number')
})

test('grouped movements stay isolated, including undo and an empty balance', () => {
  const { m, act, rows } = open('지점 물품 양# | signed 양 | by 지점 물품 | sum 양')
  assert.ok(act({ 지점: '북', 물품: '끈', 양: 13 }))
  assert.ok(act({ 지점: '남', 물품: '끈', 양: 11 }))
  assert.equal(act({ 지점: '남', 물품: '끈', 양: 12 }, 1), false)
  assert.ok(act({ 지점: '북', 물품: '끈', 양: 13 }, 1))
  assert.ok(rows().some((r) => r[0] === '북' && r.includes(0)))
  assert.ok(rows().some((r) => r[0] === '남' && r.includes(11)))
  m.undo()
  assert.ok(rows().some((r) => r[0] === '북' && r.includes(13)))
  m.reset()
  assert.equal(rows().length, 0)
})

test('an empty member is eligible for a share, whole units are conserved', () => {
  const { m, of, write, rows } = open(
    '참여자 결제_원# | roster 참여자 | by 참여자 | sum 결제_원 | center'
  )
  for (const name of ['Sol', 'Deu', 'Ivy']) {
    write({ 참여자: name })
    assert.ok(m.press(of('button').find((v) => /참여자|사람|멤버/.test(v.label)).id))
  }
  write({ 참여자: 'Ivy', 결제_원: 100 })
  assert.ok(m.press(of('button').find((v) => /결제|금액|지출/.test(v.label)).id))
  assert.equal(rows().length, 3)
  const net = rows().map((r) => r.at(-1))
  assert.ok(net.every(Number.isInteger))
  assert.equal(
    net.reduce((total, v) => total + v, 0),
    0
  )
  assert.ok(
    rows()
      .find((r) => r[0] === 'Ivy')
      .at(-1) >= 66
  )
})

test('changing a read-only query preserves the journal and prevents stale answers', () => {
  const code = '전시장 점수# | by 전시장 | mean 점수'
  const { m, act } = open(code + ' | asc 점수')
  for (const [k, n] of [
    ['A', 3],
    ['B', 7],
  ])
    act({ 전시장: k, 점수: n })
  const next = m.fork(compileOutline(code + ' | desc 점수', 'Another'), { sameTurn: true })
  assert.equal(next.view.find((v) => v.kind === 'table').value[0][0], 'B')
  assert.equal(m.view.find((v) => v.kind === 'table').value[0][0], 'A')
  const stranger = m.fork(compileOutline('배우 점수# | by 배우 | mean 점수 | desc 점수'), {
    sameTurn: true,
  })
  assert.equal(stranger.view.find((v) => v.kind === 'table').value.length, 0)
})

test('reject ambiguous references, illegal writes, invalid arity and expansion attacks', () => {
  for (const invalid of [
    '',
    '제목 |',
    'constructor',
    'it#',
    '__proto__',
    'a# a',
    'a|bad',
    'n# | sum missing',
    'key at@ | mean at',
    'num# | by num | count | desc num',
    'key q# | ascending q',
    'key | unique key key',
    'x# | sum x | signed missing',
    'x# | by x | sum x',
    'x# | sum x | let y=10\\nbutton change => x=0',
    'b# | show z=fetch("x")',
    'k x# | by k | mean x | lt x __proto__=0',
    'x# | require x>0; x=9',
    'x# | show z=1 | done',
    'x# | let y=y+1',
    'abc '.repeat(10000),
    'a b c d e f g h i j k l m n o p q',
    'a# | sum a | asc a | desc a',
    'a# | sum a | sum a',
  ])
    assert.equal(compileOutline(invalid), null, invalid.slice?.(0, 50))
  assert.equal(compileOutline('장소', 'Title\nstate unsafe = 0'), null)
  assert.equal(compileOutline(null), null)
})

test('calendar aggregates compare actual dates, can be ordered and survive deletion', () => {
  const { act, rows, m, of } = open('공간 검사일@ | by 공간 | latest 검사일 | asc 검사일')
  for (const [공간, 검사일] of [
    ['동쪽', '2024-02-29'],
    ['서쪽', '2025-01-02'],
    ['동쪽', '2025-01-11'],
    ['서쪽', '2024-12-31'],
  ])
    assert.ok(act({ 공간, 검사일 }))
  assert.deepEqual(rows(), [
    ['서쪽', '2025-01-02'],
    ['동쪽', '2025-01-11'],
  ])
  assert.ok(m.press(of('list')[0].id, 2))
  assert.deepEqual(rows(), [
    ['동쪽', '2024-02-29'],
    ['서쪽', '2025-01-02'],
  ])
  assert.ok(m.undo())
  assert.equal(rows()[0][0], '서쪽')
  const history = open('시작일@ | earliest 시작일 | latest 시작일')
  const span = () => history.of('show').map((v) => v.value)
  assert.deepEqual(span(), ['—', '—'])
  history.act({ 시작일: '2025-02-03' })
  history.act({ 시작일: '2023-01-01' })
  assert.deepEqual(span(), ['2023-01-01', '2025-02-03'])
  for (const bad of [
    '가 날짜@? | latest 날짜',
    '가 숫자# | earliest 숫자',
    '가 날짜@ | by 가 | latest 날짜 | le 날짜 상한=500',
    '가 날짜@ | by 가 | earliest 날짜 | latest 날짜 | desc 날짜',
  ])
    assert.equal(compileOutline(bad), null, bad)
})
