import assert from 'node:assert/strict'
import { test } from 'node:test'
import { compose } from '../relations/compose.js'
import { lower } from '../relations/lower.js'
import { grade } from './grade.mjs'

function program([field, group, op, predicate, limit], facts = {}, bindings = {}) {
  const packet = compose(
    { kind: 'number', unit: field, keyName: '팀', threshold: limit || null, ...facts },
    {
      partition: group ? 'key' : 'global',
      reducer: op,
      comparison: predicate === 'ge' ? 'inclusive' : 'strict',
      ...bindings,
    }
  )
  return lower(packet).source
}

const filters = [
  ['none', 0],
  ['ge', 10],
  ['gt', 10],
  ['ge', 20],
  ['gt', 20],
]
const reducers = ['sum', 'mean', 'high']

test('all 120 graphs execute correctly and reject adjacent predicate and reducer mutations', () => {
  const sources = new Set()
  for (const field of ['점수', '금액', '시간', '무게']) {
    for (const group of [false, true]) {
      for (const [i, op] of reducers.entries()) {
        for (const [j, filter] of filters.entries()) {
          const target = [field, group, op, ...filter]
          const source = program(target)
          sources.add(source)
          assert.deepEqual(grade(source, target), { pass: true, reason: 'ok' }, target.join('/'))
          const otherOp = reducers[(i + 1) % reducers.length]
          const otherFilter = filters[(j + 1) % filters.length]
          for (const mutant of [
            [field, group, otherOp, ...filter],
            [field, group, op, ...otherFilter],
          ]) {
            assert.equal(grade(source, mutant).reason, 'value', mutant.join('/'))
          }
        }
      }
    }
  }
  assert.equal(sources.size, 120)
})

test('max distinguishes every filter, even when the final maxima are identical', () => {
  for (const group of [false, true]) {
    const targets = filters.map((f) => ['점수', group, 'high', ...f])
    for (const target of targets) {
      const source = program(target)
      for (const alt of targets) assert.equal(grade(source, alt).pass, target === alt)
    }
  }
})

test('a numeric field may carry its unit, and the team key may be named 이름', () => {
  const target = ['무게', true, 'mean', 'ge', 10]
  const source = program(target, { keyName: '이름', unit: '무게_kg' })
  assert.equal(grade(source, target).pass, true)
  assert.equal(grade(source, ['시간', true, 'mean', 'ge', 10]).reason, 'field')
  assert.equal(grade(source, ['무게', false, 'mean', 'ge', 10]).reason, 'group')
  for (const unit of ['무게금액', '무게_원', '값']) {
    assert.equal(grade(program(target, { unit }), target).reason, 'field')
  }
  assert.equal(grade(program(target, { keyName: '종류' }), target).reason, 'group')
  assert.equal(grade(program(target, { dynamic: true }), target).pass, false)
})

test('rejects post-aggregation filters, replacement, disabled actions and live previews', () => {
  const target = ['점수', true, 'sum', 'ge', 10]
  for (const mutation of [{ attach: 'reduced' }, { identity: 'replace' }]) {
    assert.equal(grade(program(target, {}, mutation), target).reason, 'value')
  }
  const scalar = ['금액', false, 'sum', 'none', 0]
  const source = program(scalar)
  assert.equal(grade(source.replace('추가 =>', '추가 if 0 =>'), scalar).reason, 'press')
  assert.equal(grade(source.replace(/show .+/, 'show 합계 = 금액'), scalar).reason, 'input')
})

test('only explicit abstention passes an out-of-scope request', () => {
  const target = ['시간', false, 'high', 'gt', 20]
  const source = program(target)
  assert.deepEqual(grade(null, null), { pass: true, reason: 'rejected' })
  for (const invalid of [source, '', undefined]) assert.equal(grade(invalid, null).pass, false)
  assert.equal(grade(null, target).reason, 'declined')
  assert.equal(grade('invalid source', target).reason, 'program')
  assert.equal(grade(source, ['시간', false, 'high', 'none', 20]).reason, 'target')
})
