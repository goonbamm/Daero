// Run with python3 research/decomposition/parity.py
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { createGraphNetwork, encode } from '../../public/graph-net.js'

const { model, cases } = JSON.parse(readFileSync(0, 'utf8'))
const predict = createGraphNetwork(model)
const maxError = { scores: 0, pointerScores: 0 }
assert.equal(cases.length, 96)
assert.ok(cases.some(({ tokens }) => tokens.filter((t) => /^\d/.test(t)).length >= 2))
for (const [index, expected] of cases.entries()) {
  const { text, tokens, ids, numbers } = expected
  const context = `example ${index + 1}`
  assert.deepEqual(encode(text), { tokens, ids }, context)
  const actual = predict(text)
  assert.deepEqual(actual.numbers, numbers, context)
  for (const key of Object.keys(maxError)) {
    assert.deepEqual(Object.keys(actual[key]), Object.keys(expected[key]), context)
    for (const [name, value] of Object.entries(expected[key])) {
      const error = Math.abs(actual[key][name] - value)
      assert.ok(error <= 1e-5, `${context} ${key}.${name} error ${error}`)
      maxError[key] = Math.max(maxError[key], error)
    }
  }
}
console.log({ step: model.step, examples: cases.length, maxError })
