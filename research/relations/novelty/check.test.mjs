import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { decode, encode } from '../codec.js'
import { compose } from '../compose.js'
import { lower } from '../lower.js'
import { correct, questions, read } from '../checks/evaluate.mjs'
import { dates, keys } from '../regression/manual.mjs'
import { execute } from '../regression/runner.js'
import { compare, mutations, normalize, trainingShapes } from './index.mjs'
import { baseline } from './check.mjs'
import { numeric } from './graph.mjs'

const fixture = (name) => JSON.parse(readFileSync(new URL(name, import.meta.url)))
const packet = (slots) => encode('검사', slots)
const dev = new Map(
  questions(read('first')).map((q) => {
    const { facts, edges } = correct(q)
    return [q.id, compose(facts, edges)]
  })
)
function fingerprints(p) {
  return normalize(p)
    .map((r) => r.guarded)
    .sort()
}
function permute(slots, order) {
  return order.map((id) => {
    const [op, label, ...args] = slots[id]
    return [op, label, ...args.map((j) => (numeric(op) ? j : order.indexOf(j)))]
  })
}

test('each of the 52 published shapes retrieves its own training ID for every projection', () => {
  assert.equal(trainingShapes, 52)
  const archive = fixture('../results/proof-8192.shapes.json')
  for (const [id, rows] of Object.entries(archive)) {
    const slots = rows.map(([op, ...args], i) => [op, '열' + i, ...(numeric(op) ? [0] : args)])
    const { status, results } = compare(packet(slots))
    assert.equal(status, 'seen', id)
    for (const r of results) {
      assert(r.matches.includes(id))
      assert(r.guardedMatches.includes(id))
      assert.equal(r.ambiguous, false)
    }
  }
})

test('an unused name column explains all eight additional development matches', () => {
  const results = baseline()
  assert.equal(results.development, 64)
  assert.equal(results.original, 56)
  assert.equal(results.covered, 64)
  assert.equal(results.withGuards, 64)
  assert.equal(results.additional.length, 8)
  assert(results.additional.every((id) => id.startsWith('bound-')))
})

test('the two behaviors of each public development contrast remain distinct', () => {
  for (const { axis } of read('first')) {
    const a = fingerprints(dev.get(axis + '-1-a'))
    const b = fingerprints(dev.get(axis + '-1-b'))
    assert.notDeepEqual(a, b, axis)
  }
})

test('renaming, changing values, reordering fields, columns and controls do not create novelty', () => {
  const original = dev.get('scope-1-b')
  const rows = permute(decode(original), [1, 0, 2, 5, 6, 3, 4])
  rows[0][1] = '수치'
  rows[0][2] = 9
  rows[1][1] = '항목'
  rows[2].splice(2, 2, 0, 1)
  rows[6].splice(3, 2, 0, 1)
  assert.deepEqual(fingerprints(packet(rows)), fingerprints(original))
  assert.deepEqual(fingerprints(packet(keys.R09)), fingerprints(packet(keys.S14)))
  const cap = dev.get('cap-1-a')
  const clipped = decode(cap)
  clipped.find(([op]) => op === 'const')[2] += 1
  const min = clipped.find(([op]) => op === 'min')
  min.splice(2, 2, min[3], min[2])
  assert.deepEqual(fingerprints(packet(clipped)), fingerprints(cap))
})

test('recorded and live dates have distinct roles and reversed comparisons match', () => {
  const p = dev.get('due-1-a')
  const rows = decode(p)
  const cmp = rows.find(([op]) => op === 'lt')
  cmp[0] = 'gt'
  assert.notDeepEqual(fingerprints(packet(rows)), fingerprints(p))
  cmp.splice(2, 2, cmp[3], cmp[2])
  assert.deepEqual(fingerprints(packet(rows)), fingerprints(p))
})

test('an extra result cannot change a known result or establish novelty by default', () => {
  const p = packet(dates.R10)
  assert.equal(compare(p).status, 'review')
  assert.equal(compare(p, 11).status, 'seen')
  assert.equal(compare(p, 15).status, 'candidate')
  const [total] = normalize(p, 11)
  assert(!total.dependencies.includes(15))
  const [withDate] = normalize(packet(dates.S02), 13)
  assert.equal(total.guarded, withDate.guarded)
  const scope = dev.get('scope-1-b')
  assert.equal(compare(scope, { slot: 4, column: 1 }).status, 'seen')
  assert.throws(() => compare(scope, { slot: 4, column: 2 }), SyntaxError)
  assert.throws(() => compare(scope, 0), SyntaxError)
  const invalid = structuredClone(scope)
  invalid.rows[0][4] = 1
  assert.throws(() => compare(invalid), SyntaxError)
})

test('late guards are dependencies and a guard change alone cannot support novelty', () => {
  const p = packet(dates.R10)
  const late = packet(permute(dates.R10, [0, 1, 2, 3, 4, 5, 6, 7, 8, 10, 11, 12, 13, 14, 15, 9]))
  const [a] = normalize(p, 11)
  const [b] = normalize(late, 10)
  assert.equal(a.guarded, b.guarded)
  assert(b.dependencies.includes(15))
  const drop = mutations(p, 11).find((x) => x.change.kind === 'drop')
  const result = compare(drop.packet, 10)
  assert.equal(result.status, 'seen')
  assert.equal(result.results[0].core, a.core)
  assert.equal(result.results[0].guardedMatches.length, 0)
})

test('public R11 actions detect a valid write mutation with the same controls', () => {
  const p = packet(keys.R11)
  const pristine = structuredClone(p)
  const steps = fixture('../regression/actions.json').R11
  const options = mutations(p, 6)
  const alt = options.find(({ change }) => change.slot === 2 && change.to === 'append')
  assert(alt)
  assert.equal(compare(p, 6).status, 'candidate')
  assert.equal(compare(alt.packet, 6).status, 'seen')
  assert.deepEqual(p, pristine)
  assert.equal(execute(lower(p).source, steps).checks, 5)
  assert.throws(() => execute(alt.source, steps), /mismatch /)
})
