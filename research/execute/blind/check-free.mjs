// After anonymous review, run each proposed success with concrete values.
// This test reads archived offers, never rewrites or reranks them.
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { createMachine } from '../../../public/program.js'
const load = (name) =>
  readFileSync(process.argv[2] + '/' + name + '.jsonl', 'utf8')
    .trim()
    .split('\n')
    .map(JSON.parse)
const tested = new Set()
const offers = load('masked')
function machine(key) {
  const { specs } = offers.find((x) => x.key === key)
  assert.equal(specs.length, 1)
  tested.add(key)
  return createMachine(specs[0].source)
}
for (const [key, input, button, output] of [
  ['008abde81cb401cc', '후보', 7, 8],
  ['0e30919827e0b0db', '이름', 2, 3],
]) {
  const m = machine(key)
  const names = ['카레', '비빔밥', '칼국수']
  for (const menu of names) {
    m.set(input, menu)
    assert(m.press(1))
  }
  for (let i = 0; i < 16; i++) {
    assert(m.press(button))
    const v = m.view[output].value
    if (Array.isArray(v)) assert.equal(v.length, 1)
    assert(names.includes(Array.isArray(v) ? v[0] : v))
  }
}
{
  const m = machine('5390e14de5277855')
  const entries = [
    ['후추', '2030-05-09'],
    ['간장', '2030-01-03'],
    ['참기름', '2030-02-15'],
  ]
  for (const [item, expiry] of entries) {
    m.set('항목', item)
    m.set('유효기한', expiry)
    assert(m.press(2))
  }
  assert.deepEqual(m.view[5].value, [entries[1], entries[2], entries[0]])
}
for (const r of load('reviews')) if (r.pass) assert(tested.has(r.key), 'untested offer ' + r.key)
console.log('Verified candidate workflows', tested.size)
