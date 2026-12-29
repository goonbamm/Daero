// Check full programs after streaming genuine audio in replay.py.
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { gunzipSync } from 'node:zlib'
import { grade } from '../grade.mjs'
import { Endpoint } from '../web/endpoint.js'

const [detectorPath, rawPath] = process.argv.slice(2)
const load = (buf) =>
  buf
    .toString()
    .trim()
    .split('\n')
    .map((line) => JSON.parse(line))
const tasks = load(
  readFileSync(new URL('../incremental/agreement/data/holdout.jsonl', import.meta.url))
)
const gate = JSON.parse(readFileSync(detectorPath))
const rows = load(gunzipSync(readFileSync(rawPath)))
assert.equal(gate.task, 'check')
assert.equal(gate.summary[0].ms, new Endpoint().pause * 20)
assert.equal(tasks.length, 180)
assert.equal(rows.length, 180)
assert.equal(gate.records.length, 180)
const results = rows.map((r, i) => {
  const { id, target } = tasks[i]
  assert.equal(id, r.id)
  assert.equal(id, gate.records[i].id)
  const { end, stops } = gate.records[i].clean
  assert.equal(r.manual.ms, 80 * Math.ceil(end / 80))
  assert.equal(r.auto.ms, stops[0] ?? 14000)
  const calls = {}
  for (const mode of ['manual', 'auto']) {
    const actual = r[mode]
    const { pass, reason } = grade(actual.source, target)
    calls[mode] = pass ? (target ? 'correct' : 'rejected') : actual.source ? 'wrong' : 'abstain'
    if (!pass) assert(reason)
  }
  return { id, ...calls, early: r.auto.ms < end, delta: r.auto.ms - r.manual.ms }
})
function count(arr, key) {
  const table = {}
  for (const row of arr) {
    const k = key(row)
    table[k] = (table[k] || 0) + 1
  }
  return table
}
const groups = {}
for (const [name, slice] of [
  ['positive', true],
  ['outside', false],
]) {
  const group = results.filter((_, i) => !!tasks[i].target === slice)
  groups[name] = {
    n: group.length,
    manual: count(group, (r) => r.manual),
    auto: count(group, (r) => r.auto),
    paired: count(group, (r) => r.manual + ' -> ' + r.auto),
    earlyEnd: group.filter((r) => r.early).length,
  }
}
console.log(JSON.stringify({ groups, results }, null, 2))
