import assert from 'node:assert/strict'
import test from 'node:test'
import { compileFlow } from '../../public/flow-compiler.js'
test('invalid references, arities, untrusted labels and excess nodes fail closed', () => {
  for (const node of [
    ['show', 'bad', '$missing'],
    ['show', 'bad', ['min']],
    ['show', 'bad', ['a)\nshow bad = (b', 1]],
    ['show', 'oops\nnum x', 3],
    ['button', 'bad if x', true, [['n', 1]]],
    ['button', 'bad', true, [['n = 2; n', 1]]],
    ['show', 'result', ['if', true, 1]],
    ['button', 'start', true, [['n', 3]], 0],
    ['show', 'bad', '$n+3'],
  ])
    assert.equal(compileFlow({ title: 'test', nodes: [['num', 'n', 2], node] }), null)
  assert.equal(compileFlow({ title: 'test', nodes: Array(80).fill(['show', 'value', 0]) }), null)
})
