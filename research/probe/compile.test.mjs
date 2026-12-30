import assert from 'node:assert/strict'
import test from 'node:test'
import { createMachine } from '../../public/program.js'
import { valid } from '../../public/schema.js'
import { compile } from './compile.mjs'

const base = {
  mode: 'record',
  key: 'no',
  flag: 'no',
  write: 'append',
  map: 'x',
  where: 'any',
  reduce: 'sum',
  group: 'no',
  window: 'all',
}
function build(overrides) {
  const specs = compile({ ...base, ...overrides })
  assert(valid(specs))
  return createMachine(specs[0].source)
}
function push(m, ...row) {
  const inputs = m.view.filter((v) => ['text', 'num', 'check'].includes(v.kind))
  assert.equal(inputs.length, row.length)
  inputs.forEach((v, i) => m.set(v.label, row[i]))
  const save = m.view.find((v) => v.kind === 'button')
  assert(m.press(save.id))
}
function result(m) {
  return m.view.find((v) => !v.interactive && ['table', 'show', 'list'].includes(v.kind)).value
}

test('the latest three entries are selected before testing their calculated value and flag', () => {
  const m = build({
    window: 'last',
    n: 3,
    key: 'yes',
    group: 'yes',
    flag: 'negative',
    map: 'mul',
    where: 'ge',
    limit: 10,
    reduce: 'mean',
  })
  push(m, 'a', 10, 1, false)
  push(m, 'b', 8, 2, false)
  push(m, 'a', 4, 5, false)
  assert.deepEqual(result(m), [
    ['a', 15],
    ['b', 16],
  ])
  push(m, 'b', 5, 7, true)
  assert.deepEqual(result(m), [
    ['b', 16],
    ['a', 20],
  ])
  push(m, 'b', 1, 8, false)
  assert.deepEqual(result(m), [['a', 20]])
  assert(m.undo())
  assert.deepEqual(result(m), [
    ['b', 16],
    ['a', 20],
  ])
})
test('updates in place replace flag values, preserving key order on re-entry', () => {
  const m = build({ key: 'yes', flag: 'yes', reduce: 'distinct', write: 'upsert' })
  push(m, ' a ', true)
  push(m, 'b', true)
  push(m, 'a', false)
  assert.deepEqual(result(m), ['b'])
  push(m, 'a', true)
  assert.deepEqual(result(m), ['a', 'b'])
  m.press('삭제', 0)
  assert.deepEqual(result(m), ['b'])
})
test('raw keys repeat and distinct keys retain only first matches', () => {
  for (const reduce of ['raw', 'distinct']) {
    const m = build({ key: 'yes', where: 'le', limit: 0, map: 'sub', reduce })
    push(m, 'r', 4, 1)
    push(m, 's', 1, 1)
    push(m, 'r', 1, 2)
    push(m, 's', 0, 1)
    assert.deepEqual(result(m), reduce === 'raw' ? ['s', 'r', 's'] : ['s', 'r'])
  }
})
test('a selected edit follows its row through a deletion and cannot resurrect a removed row', () => {
  const m = build({})
  push(m, 5)
  push(m, 10)
  push(m, 20)
  m.press('수정', 2)
  m.press('삭제', 0)
  push(m, 13)
  assert.equal(result(m), 23)
  m.press('수정', 0)
  m.press('삭제', 0)
  push(m, 7)
  assert.equal(result(m), 20)
})
test('division rejects zero, negative high and positive low ignore the empty sentinel', () => {
  for (const [reduce, n] of [
    ['low', 3],
    ['high', -3],
  ]) {
    const m = build({ map: 'div', reduce })
    assert.equal(result(m), 0)
    assert.equal(m.press('추가'), false)
    push(m, n * 2, 2)
    push(m, n * 4, 2)
    assert.equal(result(m), n)
  }
})
test('count only explicitly enabled measurements and include both signs', () => {
  const m = build({ where: 'gt', limit: -2, reduce: 'count', map: 'add' })
  for (const [a, b] of [
    [1, -3],
    [2, -3],
    [3, 1],
    [-10, 7],
  ])
    push(m, a, b)
  assert.equal(result(m), 2)
})
test('a step amount is not a threshold and the meter saturates', () => {
  const m = build({ mode: 'step', step: 2.5, goal: 4, unit: '점' })
  assert.equal(m.press('한 번 빼기'), false)
  m.press('한 번 추가')
  assert.equal(m.view.find((v) => v.kind === 'meter').value, 0.625)
  m.press('한 번 추가')
  assert.equal(result(m), 5)
  assert.equal(m.view.find((v) => v.kind === 'meter').value, 1)
  m.press('한 번 빼기')
  assert.equal(result(m), 2.5)
})
test('invalid plans cannot introduce source or unsupported operands', () => {
  for (const overrides of [
    { map: 'constructor' },
    { write: 'upsert' },
    { reduce: 'raw' },
    { reduce: 'distinct', group: 'yes', key: 'yes' },
    { where: 'ge', limit: Infinity },
    { window: 'last', n: 7 },
    { window: 'last', n: NaN },
    { reduce: 'count', key: 'yes', map: 'mul' },
    { mode: 'step', step: 0 },
    { mode: 'step', step: 1, goal: 0 },
    { mode: 'step', step: '3\nbutton 추가 => x=0' },
  ])
    assert.equal(compile({ ...base, ...overrides }), null)
  const m = build({
    key: 'yes',
    map: 'add',
    flag: 'yes',
    labels: { key: '이름', nums: ['점수', '점수'], flag: '지출\nbutton 추가 => x=0' },
  })
  assert.deepEqual(
    m.view.slice(0, 5).map((v) => v.label),
    ['해당여부 표시만', '이름', '점수', '점수2', '해당여부']
  )
  assert.equal(m.view.filter((v) => v.kind === 'button').length, 1)
  push(m, 'a', 2, 3, true)
  assert.equal(result(m), 5)
})
