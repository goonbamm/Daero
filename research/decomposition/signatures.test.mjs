import assert from 'node:assert/strict'
import test from 'node:test'
import { events } from '../../public/graph-events.js'
import { rows } from '../../public/graph-rows.js'
import { compare, signatures } from './novelty.mjs'

const base = `app A
num x = 0
num y = 1
state z = 0
let goal = y * 2
button Go if z < goal => z += x
button Stop => z = 0
alert z >= goal => "Done"
show X = z
meter Y = z / goal`

test('relabeling, reordering, inlining, duplicate outputs and unused declarations', () => {
  const equivalent = `app B
num B = number("1e-7")
num A = -1
text unused = ""
state C = -42
let redundant = floor(A)
let renamed = (C)
show Last = C / (B * 11)
show First = renamed
show Duplicate = C
alert C >= B * 11 => "a => b"
button Reset => C = -3
button More if C < B * 11 => C = C + A`
  assert.deepEqual(signatures(base), signatures(equivalent))
})

test('structural identity tracks field types, cross-output dependencies and repeated operands', () => {
  const sig = signatures(base)
  for (const rewired of [
    base.replace('num x', 'state x'),
    base.replace('show X = z', 'show X = x'),
    base.replace('z += x', 'z += y'),
    base.replace('z / goal', 'goal / z'),
  ]) {
    assert.notEqual(signatures(rewired).structure, sig.structure)
    assert.equal(signatures(rewired).logic, sig.logic)
  }
})

test('predicates and effects survive normalization', () => {
  for (const change of [base.replace('z < goal', 'z <= goal'), base.replace('+=', '-=')]) {
    assert.notEqual(signatures(base).structure, signatures(change).structure)
    assert.notEqual(signatures(base).logic, signatures(change).logic)
  }
  const actions = base.replace('z += x', 'z += x; x = 0')
  assert.notEqual(
    signatures(actions).structure,
    signatures(actions.replace('z += x; x = 0', 'x = 0; z += x')).structure
  )
})

test('table headers, chart presentation and migration metadata carry no novelty', () => {
  assert.deepEqual(
    signatures('app A\nstate a = []\nchart A = a'),
    signatures('app B\nstate b = []\nlist B = b')
  )
  const one = 'app A\nstate a = slice(["x"],0,0)\ntable T = ["first"],a'
  const two = 'app B\nstate b = []\ntable S = ["other, label"],b'
  assert.deepEqual(signatures(one), signatures(two))
  const grouped = (metrics) =>
    signatures(rows({ state: ['rows'], calculation: ['groupBy', ...metrics] }))
  assert.deepEqual(grouped(['sum', 'mean']), grouped(['mean', 'sum']))
})

test('row compiler defaults, implicit dependencies and dead calculations', () => {
  const g = { state: ['rows'], calculation: ['mean', 'sum'], condition: ['upper'] }
  assert.deepEqual(
    signatures(rows(g)),
    signatures(
      rows({
        ...g,
        state: ['rows', 'value'],
        calculation: ['sum', 'mean'],
        numbers: { upper: 1e-7 },
      })
    )
  )
  const sample = {
    state: ['rows'],
    action: ['shuffle', 'draw', 'toggle'],
    calculation: ['count', 'groupBy', 'product'],
  }
  assert.notEqual(signatures(rows(sample)).logic, signatures(rows(g)).logic)
  // A value column by itself does not activate the dormant projection.
  assert.deepEqual(
    signatures(rows({ state: ['rows', 'value'] })),
    signatures(rows({ state: ['rows', 'units'] }))
  )
})

test('event compiler aliases and different numeric inputs', () => {
  const g = {
    state: ['counter', 'opponent', 'history', 'phase'],
    condition: ['leadTwo'],
    calculation: ['turn', 'period', 'progress'],
    action: ['increase', 'scoreOther', 'decrease', 'reset'],
  }
  const alias = {
    ...g,
    calculation: ['deuce', 'period', 'progress'],
    numbers: { goal: 31, step: 1e-8 },
  }
  assert.deepEqual(signatures(events(g)), signatures(events(alias)))
})

test('weighted corpus counts, coarse collisions, unseen logic and missing predictions', async () => {
  const training = [
    JSON.stringify({ source: base, count: 2 }),
    JSON.stringify({ source: base.replace('x = 0', 'x = 2'), count: 3 }),
  ]
  const predictions = [base, base.replace('z += x', 'z += y'), base.replace('+=', '-='), null].map(
    (source, id) => ({ source, id })
  )
  assert.deepEqual(await compare(training, predictions), [
    { id: 0, predicted: true, structureMatches: 5, logicMatches: 5, novel: false },
    { id: 1, predicted: true, structureMatches: 0, logicMatches: 5, novel: false },
    { id: 2, predicted: true, structureMatches: 0, logicMatches: 0, novel: true },
    { id: 3, predicted: false, structureMatches: null, logicMatches: null, novel: false },
  ])
})
