import assert from 'node:assert/strict'
import test from 'node:test'
import { compileSlots } from '../../../public/flow-ops.js'
import { score, values, reference } from './judge.mjs'

const goal = { unit: '무게', scope: 'all', metrics: ['sum'], condition: null, threshold: null }
function app({ unit, scope, metrics, condition, threshold }, { old = false, cap = false } = {}) {
  const nodes = Array.from({ length: 16 }, () => ({
    op: 'none',
    scope: 'scalar',
    unit: '값',
    args: [],
  }))
  function set(i, op, args = [], s = 'scalar') {
    Object.assign(nodes[i], { op, args, scope: s })
    return nodes[i]
  }
  set(0, 'input', [], 'row').unit = unit
  const group = scope === 'group'
  if (!old) {
    set(4, 'rows')
    set(9, 'space', [4])
    if (group) set(2, 'key', [], 'row')
    set(15, 'insert', [4, 9])
  } else set(15, 'append')
  if (condition || cap) {
    Object.assign(set(5, 'fixed'), {
      value: cap ? 2 : threshold,
      at: 0,
      unit: cap ? '상한' : '기준',
    })
    if (cap) set(7, 'lo', [0, 5], 'row')
    if (condition) set(8, condition, [0, 5], 'row')
  }
  metrics.forEach((m, j) => {
    const values = m === 'count' ? (old ? [] : [4]) : [cap ? 7 : 0]
    set(10 + 2 * j, m, [...values, ...(group && !old ? [2] : [])], scope)
  })
  const source = compileSlots(nodes)
  assert(source)
  return { nodes, source }
}

test('independent known sums, averages and limits after both checkpoints', () => {
  assert.deepEqual(reference({ ...goal, metrics: ['sum', 'mean'] }), [
    [36, 9],
    [83, 10.375],
  ])
  assert.deepEqual(reference({ ...goal, scope: 'group', metrics: ['min', 'max'] }), [
    [
      ['가', 5, 16],
      ['나', 4, 11],
    ],
    [
      ['가', 1, 23],
      ['나', 2, 21],
    ],
  ])
  const above = { ...goal, scope: 'group', metrics: ['count'], condition: 'gt', threshold: 20 }
  assert.deepEqual(reference(above), [
    [],
    [
      ['가', 1],
      ['나', 2],
    ],
  ])
  assert.deepEqual(reference({ ...above, metrics: ['max'], condition: 'ge' }), [
    [],
    [
      ['가', 20],
      ['나', 23],
    ],
  ])
  assert.deepEqual(values(above), [17, 20, 20, 18, 22, 23, 20, 22])
})
test('both legacy append and insert are accepted when they compute the requested quantity', () => {
  for (const old of [true, false])
    for (const scope of ['group', 'all'])
      for (const op of ['sum', 'mean', 'min', 'max']) {
        const g = { ...goal, scope, metrics: [op] }
        assert.equal(score(g, app(g, { old })).verdict, 'pass')
      }
})
test('order of the two metrics is free, dropping a metric fails', () => {
  for (const scope of ['group', 'all']) {
    const g = { ...goal, scope, metrics: ['max', 'min'] }
    assert.equal(score(g, app({ ...g, metrics: ['min', 'max'] })).verdict, 'pass')
    assert.equal(score(g, app({ ...g, metrics: ['min'] })).reason, 'metric')
  }
})
test('numerical checks reject a graph that clips per-entry values', () => {
  assert.equal(score(goal, app(goal, { cap: true })).reason, 'numeric')
})
test('identical success values cannot replace the requested comparison or threshold', () => {
  const g = { ...goal, condition: 'ge', threshold: 8, metrics: ['max'] }
  assert.equal(score(g, app({ ...g, condition: 'gt' })).reason, 'condition')
  assert.equal(score(g, app({ ...g, threshold: 7 })).reason, 'threshold')
  assert.equal(score(g, app({ ...g, condition: null, threshold: null })).reason, 'condition')
})
test('corruption is an error, not a model failure', () => {
  const a = app(goal)
  a.source = 'app 오류'
  assert.throws(() => score(goal, a))
})
