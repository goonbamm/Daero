// Compare raw per-slot logits before type masks, argmax, and candidate selection.
// node research/wiring/js-parity.mjs /tmp/wiring-parity.json
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { createWiringNetwork } from '../../public/wiring-net.js'

const fixture = JSON.parse(readFileSync(process.argv[2] ?? 0, 'utf8'))
const cases = Array.isArray(fixture) ? fixture : fixture.cases
const model = fixture.model ?? (await import('../../public/wiring-weights.js')).default
const predict = createWiringNetwork(model)
const maxError = { op: 0, scope: 0, unit: 0, start: 0, end: 0, args: 0 }
let logits = 0
let rows = 0
let nearTies = 0
function compare(actual, expected, key, context) {
  assert.equal(actual.length, 16, context)
  assert.equal(expected.length, 16, context)
  for (let s = 0; s < 16; s++) {
    const a = actual[s]
    const b = expected[s]
    assert.equal(a.length, b.length, context)
    assert.ok(a.length > 0, context)
    rows++
    for (let j = 0; j < a.length; j++) {
      const error = Math.abs(a[j] - b[j])
      const tol = 5e-5 + Math.abs(b[j]) * 1e-5
      assert.ok(error <= tol, `${context} ${key}[${s}][${j}] error ${error}`)
      maxError[key] = Math.max(maxError[key], error)
      logits++
    }
    const chosen = a.indexOf(Math.max(...a))
    const winner = b.indexOf(Math.max(...b))
    // Unused slots can have near-identical logits. Report any reversal.
    if (chosen !== winner) {
      assert.ok(b[winner] - b[chosen] <= 1e-4, `${context} ${key}[${s}] argmax`)
      nearTies++
    }
  }
}

assert.ok(cases.length)
assert.deepEqual(predict('!?').tokens, [])
const first = predict(cases[0].text)
const before = structuredClone(first)
for (const [i, expected] of cases.entries()) {
  const actual = predict(expected.text)
  const context = 'example ' + (i + 1)
  assert.deepEqual(actual.tokens, expected.tokens, context)
  for (const key of ['op', 'scope', 'unit', 'start', 'end']) {
    compare(actual[key], expected[key], key, context)
  }
  assert.equal(actual.args.length, 3)
  assert.equal(expected.args.length, 3)
  for (let j = 0; j < 3; j++) compare(actual.args[j], expected.args[j], 'args', context)
}
assert.deepEqual(first, before, 'saved output was overwritten')
assert.deepEqual(predict(cases[0].text), before, 'a previous sequence affected inference')
console.log(JSON.stringify({ examples: cases.length, rows, logits, nearTies, maxError }, null, 2))
