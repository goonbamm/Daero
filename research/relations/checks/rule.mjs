import assert from 'node:assert/strict'
import { read, questions, capture, report, typed } from './evaluate.mjs'
const first = process.argv.includes('--first')
const pairs = first ? read('first') : [...read('first'), ...read('more')]
assert.equal(pairs.length, first ? 8 : 32)
const rows = questions(pairs)
const options = process.argv.includes('--typed') ? typed : {}
const result = report(
  rows.map((q) => capture(q, options)),
  first ? [] : read('out'),
  null,
  0,
  true,
  options
)
assert.equal(result.summary.both, rows.length)
console.log(JSON.stringify(result, null, 2))
