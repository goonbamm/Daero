import test from 'node:test'
import assert from 'node:assert/strict'
import { parseFormula } from '../public/formula.js'
import { valid } from '../public/schema.js'

test('formula inputs, constants, arithmetic precedence and percentages', () => {
  const model = parseFormula('단가 4500원 × 수량 12개 - 쿠폰 500원')
  assert.deepEqual(
    model.fields.map((x) => x.label),
    ['단가', '수량', '쿠폰']
  )
  assert.equal(model.evaluate([4500, 12, 500]), 53500)
  assert.equal(model.evaluate([2000, 1, 50]), 1950)
  assert.equal(parseFormula('원가 1234 * (1 - 할인율 10%)').evaluate([1000, 30]), 700)
  assert.equal(parseFormula('Distance 42.195km / time 3h').evaluate([60, 3]), 20)
  assert.equal(parseFormula('A1 / (B2 - C3)').evaluate([1, 2, 2]), null)
  assert.equal(parseFormula('A 5 * 2').evaluate([Infinity]), null)
  assert.equal(parseFormula('A 5 * 2').evaluate([]), null)
  assert.equal(parseFormula('A 5 * 2').evaluate(['1']), null)
})

test('formulas never evaluate arbitrary syntax', () => {
  for (const x of [
    null,
    {},
    '',
    '4+4',
    'a 1',
    'a 1+',
    'a 1;alert(0)',
    'a 1 * window.open()',
    'a 1 ** 2',
    'a 2 + a 3',
    'a 1 / 2.',
    'a 1 * (' + '('.repeat(10) + 'b 2' + ')'.repeat(11),
    'a 1 + 1e16',
    'a 1' + ' + 2'.repeat(12),
    'A'.repeat(10000),
  ]) {
    assert.equal(parseFormula(x), null, String(x).slice(0, 30))
    assert.ok(!valid([{ type: 'calculator', title: 'X', formula: x }]))
  }
})
