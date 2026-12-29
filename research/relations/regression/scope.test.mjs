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
