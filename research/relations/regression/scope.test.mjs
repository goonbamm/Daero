import assert from 'node:assert/strict'
import test from 'node:test'
import { createMachine } from '../../../public/program.js'
import { encode } from '../codec.js'
import { lower } from '../lower.js'

const key = ['text', 'Key'],
  value = ['num', 'Total', 0]
const make = (slots) => createMachine(lower(encode('Local', slots)).source)
const view = (m) => m.view.find((v) => v.kind === 'table').value
test('replace reads only the selected row, even in a filtered view', () => {
  const m = make([
    key,
    value,
    ['upsert', 'Save', 0, 1],
    ['const', '', 1],
    ['add', '', 1, 3],
    ['gt', '', 1, 3],
    ['where', '', 2, 5],
    ['replace', 'Increment', 6, 0, 1, 4],
    ['table', 'All', 2, 0, 1],
  ])
  for (const [k, v] of [
    ['a', 0],
    ['b', 10],
    ['c', 90],
  ]) {
    m.set('Key', k)
    m.set('Total', v)
    m.press('Save')
  }
  m.press('Increment', 0)
  assert.deepEqual(view(m), [
    ['a', 0],
    ['b', 11],
    ['c', 90],
  ])
  m.undo()
  assert.deepEqual(view(m), [
    ['a', 0],
    ['b', 10],
    ['c', 90],
  ])
})
test('a join drops the right hand columns and never rebinds them to a form', () => {
  const parent = [
    key,
    value,
    ['upsert', 'Parent', 0],
    ['appendTo', 'Child', 2, 0, 1],
    ['joinSum', 'Sum', 2, 3, 0, 1],
  ]
  assert.throws(() => make([...parent, ['table', 'Report', 4, 0, 4, 1]]), /out of scope/)
  assert.throws(() => make([...parent, ['remove', 'Delete', 2]]), /orphan/)
  const m = make([...parent, ['global', 'Current', 1], ['table', 'Report', 4, 0, 4, 5]])
  for (const [k, v] of [
    ['a', 10],
    ['b', 33],
  ]) {
    m.set('Key', k)
    m.press('Parent')
    m.set('Total', v)
    m.press('Child')
  }
  m.set('Total', 90)
  assert.deepEqual(view(m), [
    ['a', 10, 90],
    ['b', 33, 90],
  ])
})
test('transfers cannot be split by a unilateral delete', () => {
  const pair = [
    key,
    value,
    ['text', 'To'],
    ['upsert', 'Names', 0],
    ['appendTo', 'Write', 3, 0, 1],
    ['transfer', 'Move', 4, 0, 2, 1],
  ]
  assert.throws(() => make([...pair, ['remove', 'Cut', 4]]), /transfer/)
})
test('sibling fields and shares outside their population cannot leak into an aggregate', () => {
  assert.throws(
    () =>
      make([
        key,
        value,
        ['append', 'Save', 0, 1],
        ['text', 'Name'],
        ['append', 'Store', 3],
        ['gSum', '', 4, 3, 1],
        ['table', 'Totals', 5, 3, 1],
      ]),
    /out of scope/
  )
  const s = [
    key,
    ['check', 'Member'],
    ['check', 'Paid'],
    ['upsert', 'Submit', 0, 1, 2],
    ['where', '', 3, 1],
    ['num', 'Bill', 100],
    ['share', 'Pay', 4, 5, 2],
  ]
  assert.throws(() => make([...s, ['table', 'Totals', 3, 0, 6]]), /out of scope/)
  assert.doesNotThrow(() => make([...s, ['table', 'Totals', 4, 0, 6]]))
})
test('editing survives a prior deletion, not a schema change', () => {
  const s = [
    key,
    value,
    ['append', 'Add', 0, 1],
    ['edit', 'Edit', 2],
    ['remove', 'Delete', 2],
    ['table', 'All', 2, 0, 1],
  ]
  const m = make(s)
  for (const [k, v] of [
    ['a', 10],
    ['b', 99],
  ]) {
    m.set('Key', k)
    m.set('Total', v)
    m.press('Add')
  }
  m.press('Edit', 1)
  m.set('Total', 200)
  m.press('Delete', 0)
  m.press('Add')
  assert.deepEqual(view(m), [['b', 200]])
  const changed = structuredClone(s)
  changed[2] = ['append', 'Add', 1, 0]
  const next = lower(encode('Local', changed)).source
  for (const sameTurn of [false, true]) assert.deepEqual(view(m.fork(next, { sameTurn })), [])
})
test('an aggregate can guard a write', () => {
  const m = make([
    key,
    ['append', 'Save', 0],
    ['count', '', 1],
    ['const', '', 2],
    ['lt', '', 2, 3],
    ['guard', '', 1, 4],
  ])
  m.set('Key', 'a')
  assert.equal(m.press('Save'), true)
  assert.equal(m.press('Save'), true)
  assert.equal(m.press('Save'), false)
})
