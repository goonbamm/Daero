import { network } from './network.mjs'
import { predict, lower } from './browser.mjs'
import weights from './weights.json' with { type: 'json' }
import parity from './parity.json' with { type: 'json' }
import dev from './dev.json' with { type: 'json' }
import { build } from '../compact/compiler.mjs'
import assert from 'node:assert/strict'
const run = network(weights)
let error = 0
for (const { x, tags, scores } of parity) {
  const actual = run(x)
  assert.deepEqual(actual.tags, tags)
  const a = actual.scores.flat(2)
  scores.flat(2).forEach((v, i) => {
    error = Math.max(error, Math.abs(v - a[i]))
  })
}
console.log('Max abs logit error:', error)
assert.ok(error < 1e-4)
assert.equal(predict('').src, '')
for (const text of dev) {
  const { src, graph } = predict(text)
  assert.equal(src, lower(graph))
  for (const n of graph) assert.equal(text.slice(n.offset, n.offset + n.value.length), n.value)
  if (src) build(src)
}
const g = [
  { op: 'start', id: 0, value: '별빛', inputs: [1] },
  { op: 'num', id: 1, value: '007', inputs: [] },
  { op: 'inc', id: 2, value: '추가', inputs: [0, 3] },
  { op: 'num', id: 3, value: '4', inputs: [] },
  { op: 'reset', id: 4, value: '초기화', inputs: [0] },
]
const { machine: m } = build(lower(g))
assert.equal(m.read('별빛'), 7)
assert.ok(m.press('별빛추가'))
assert.equal(m.read('별빛'), 11)
assert.ok(m.press('별빛초기화'))
assert.equal(m.read('별빛'), 7)
