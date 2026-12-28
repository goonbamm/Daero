// VM integration probes. No natural-language questions or evaluation prompts.
import test from 'node:test'
import assert from 'node:assert/strict'
import { createMachine } from '../../public/program.js'
import { compileIR } from '../../public/transformer-compiler.js'

const num = (name, value) => ({ kind: 'num', name, value })
const text = (name) => ({ kind: 'text', name })
const token = (op, index, value) => ({ op, index, value })
const view = (machine, kind) => machine.view.filter((v) => v.kind === kind).map((v) => v.value)
const run = (mode, fields, ...ops) => createMachine(compileIR({ mode, fields, ops }))
function add(machine, data) {
  for (const [name, value] of Object.entries(data)) assert.ok(machine.set(name, value))
  assert.ok(machine.press('추가'))
}

test('typed grouping, multiple reductions, first-metric order and editable threshold', () => {
  const app = run(
    'LOG',
    [text('이름'), num('점수')],
    token('GROUP', 0),
    token('MEAN', 1),
    token('MAX', 1),
    token('COUNT'),
    token('DELTA', 1),
    token('GE', 1, 5),
    token('ASC', 1)
  )
  assert.equal(app.press('추가'), false)
  for (const [이름, 점수] of [
    ['가', 9],
    ['나', 1],
    ['나', 6],
    ['가', 7],
  ])
    add(app, { 이름, 점수 })
  assert.deepEqual(view(app, 'table')[0], [
    ['나', 6, 6, 1, 0],
    ['가', 8, 9, 2, -2],
  ])
  assert.ok(app.set('점수_하한', 0))
  assert.deepEqual(view(app, 'table')[0], [
    ['나', 3.5, 6, 2, 5],
    ['가', 8, 9, 2, -2],
  ])
  assert.ok(app.press('입력 기록 · 누르면 삭제', 1))
  assert.deepEqual(view(app, 'table')[0][0], ['나', 6, 6, 1, 0])
})

test('compound keys and a filter preserve distinct values and count', () => {
  const app = run(
    'LOG',
    [text('구역'), text('항목'), num('수량')],
    token('GROUP', 0),
    token('GROUP', 1),
    token('DISTINCT', 2),
    token('SUM', 2),
    token('LE', 2, 15),
    token('DESC', 2)
  )
  for (const [구역, 항목, 수량] of [
    ['A', '가', 2],
    ['A', '나', 30],
    ['A', '가', 4],
    ['B', '가', 2],
    ['A', '가', 4],
  ])
    add(app, { 구역, 항목, 수량 })
  assert.deepEqual(view(app, 'table')[0], [
    ['A', '가', 2, 10],
    ['B', '가', 1, 2],
  ])
})

test('date order, unique rejection and reversible completion keep the right row', () => {
  const app = run(
    'LOG',
    [text('항목'), { name: '날짜', kind: 'date' }, { name: '시간', kind: 'time' }],
    token('ASC', 1),
    token('DONE'),
    token('UNIQUE', 0)
  )
  add(app, { 항목: 'A', 날짜: '2028-12-20', 시간: '14:10' })
  add(app, { 항목: 'B', 날짜: '2028-10-01', 시간: '18:20' })
  assert.ok(app.set('항목', '  A  '))
  assert.equal(app.press('추가'), false)
  assert.ok(app.press('완료 전환', 0))
  assert.deepEqual(view(app, 'list')[0][0], ['✓', 'B', '2028-10-01', '18:20'])
  assert.ok(app.press('입력 기록 · 누르면 삭제', 0))
  assert.deepEqual(view(app, 'list')[1], [['B', '2028-10-01', '18:20']])
  assert.ok(app.press('완료 전환', 0))
  assert.equal(view(app, 'list')[0][0][0], '○')
})

test('reductions and progress remain live after deletion, undo and changing a goal', () => {
  const app = run(
    'LOG',
    [num('금액')],
    token('SUM', 0),
    token('MIN', 0),
    token('MAX', 0),
    token('MEAN', 0),
    token('DELTA', 0),
    token('CHART', 0),
    token('TARGET', 0, 20)
  )
  add(app, { 금액: 7 })
  add(app, { 금액: 3 })
  assert.deepEqual(view(app, 'show'), [10, 3, 7, 5, -4, 10])
  assert.deepEqual(view(app, 'chart'), [[7, 3]])
  assert.deepEqual(view(app, 'meter'), [0.5])
  assert.ok(app.set('목표', 0))
  assert.deepEqual(view(app, 'meter'), [0])
  assert.ok(app.undo())
  assert.ok(app.press('입력 기록 · 누르면 삭제', 1))
  assert.deepEqual(view(app, 'meter'), [0.35])
  assert.deepEqual(view(app, 'chart'), [[7]])
})

test('sampling, shuffling and queue wrap are safe on an empty list', () => {
  const app = run('LOG', [text('이름')], token('FIRST'), token('PICK'), token('SHUFFLE'))
  for (const action of ['다음', '추첨', '섞기']) assert.equal(app.press(action), false)
  add(app, { 이름: 'A' })
  add(app, { 이름: 'B' })
  assert.ok(app.press('다음'))
  assert.deepEqual(view(app, 'show')[1], ['B'])
  assert.ok(app.press('다음'))
  assert.deepEqual(view(app, 'show')[1], ['A'])
  assert.ok(app.press('추첨'))
  assert.ok(['A', 'B'].includes(view(app, 'show')[0][0]))
  assert.ok(app.press('섞기'))
  assert.deepEqual(
    view(app, 'list')[0]
      .map((r) => r[0])
      .sort(),
    ['A', 'B']
  )
})

test('postfix arithmetic propagates zero-division errors only to dependent results', () => {
  const app = run(
    'CALC',
    [num('수량', 9), num('인원', 0)],
    token('REF', 0),
    token('REF', 1),
    token('DIV'),
    token('CEIL'),
    token('CONST', undefined, 2),
    token('MUL'),
    token('SHOW'),
    token('REF', 1),
    token('REF', 0),
    token('SUB'),
    token('ABS'),
    token('CONST', undefined, 1.7),
    token('ADD'),
    token('FLOOR'),
    token('ROUND'),
    token('SHOW')
  )
  assert.deepEqual(view(app, 'show'), ['—', 10])
  assert.ok(app.set('인원', 2))
  assert.deepEqual(view(app, 'show'), [10, 8])
  assert.ok(app.set('수량', 0))
  assert.deepEqual(view(app, 'show'), [0, 3])
})

test('duplicate labels are disambiguated for independent counters and editable caps', () => {
  const app = run('COUNTER', [num('점수'), num('점수', 3)])
  assert.equal(app.press('점수 취소'), false)
  assert.ok(app.press('점수_2 취소'))
  assert.ok(app.press('점수 추가'))
  assert.deepEqual(view(app, 'show'), [1, 2])
  const log = run('LOG', [num('한도')], token('LIMIT', 0, 20))
  add(log, { 한도: 5 })
  assert.deepEqual(view(log, 'show'), [15])
  assert.ok(log.set('한도_2', 2))
  assert.deepEqual(view(log, 'show'), [-3])
})

test('bad identifiers, malformed expressions and out-of-range references are rejected', () => {
  for (const invalid of [
    null,
    {},
    { mode: 'LOG', fields: [text('값 = 2\nbutton 실행')] },
    { mode: 'LOG', fields: [text('_rows')] },
    { mode: 'LOG', fields: [text('기록')], ops: [token('SUM', 0)] },
    { mode: 'LOG', fields: [num('항목')], ops: [token('ASC', 1)] },
    { mode: 'LOG', fields: [num('항목')], ops: [token('UNSUPPORTED')] },
    { mode: 'COUNTER', fields: [num('값', Infinity)] },
    { mode: 'CALC', fields: [num('금액')], ops: [token('MUL'), token('SHOW')] },
    { mode: 'CALC', fields: [num('금액')], ops: [token('REF', 0), token('REF', 0), token('SHOW')] },
  ])
    assert.equal(compileIR(invalid), null)
})

test('display order does not reorder the observation history or change the signed delta', () => {
  const app = run('LOG', [num('값')], token('DELTA', 0), token('DESC', 0), token('CHART', 0))
  for (const 값 of [11, 6, 20]) add(app, { 값 })
  assert.deepEqual(view(app, 'table'), [[[20], [11], [6]]])
  assert.deepEqual(view(app, 'chart'), [[11, 6, 20]])
  assert.deepEqual(view(app, 'show'), [14])
})
