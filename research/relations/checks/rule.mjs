import assert from 'node:assert/strict'
import { read, questions, capture, report } from './evaluate.mjs'
const first = process.argv.includes('--first')
const pairs = first ? read('first') : [...read('first'), ...read('more')]
assert.equal(pairs.length, first ? 8 : 32)
const rows = questions(pairs)
const result = report(rows.map(capture), first ? [] : read('out'), null, 0, true)
assert.equal(result.summary.both, rows.length)
console.log(JSON.stringify(result, null, 2))
