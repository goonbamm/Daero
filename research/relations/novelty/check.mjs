import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { compose } from '../compose.js'
import { decode } from '../codec.js'
import { correct, questions, read } from '../checks/evaluate.mjs'
import { digest, numeric } from './graph.mjs'
import { compare, trainingDigest, trainingShapes } from './index.mjs'

// Compare the published raw shape test with per-result dependency matching
// on the same 64 hand-specified development targets. No model is called.
export function baseline() {
  const shapes = JSON.parse(
    readFileSync(new URL('../results/proof-8192.shapes.json', import.meta.url))
  )
  const requests = questions([...read('first'), ...read('more')])
  let original = 0,
    covered = 0,
    withGuards = 0
  const additional = []
  for (const q of requests) {
    const { facts, edges } = correct(q)
    const packet = compose(facts, edges)
    const raw = decode(packet)
      .filter(([op]) => !['edit', 'remove'].includes(op))
      .map(([op, , ...args]) => (numeric(op) ? [op] : [op, ...args]))
    const found = Object.hasOwn(shapes, digest(JSON.stringify(raw)))
    const result = compare(packet)
    if (found) original++
    if (result.status === 'seen') {
      covered++
      if (!found) additional.push(q.id)
      if (result.results.every((r) => r.guardedMatches.length)) withGuards++
    }
  }
  return {
    trainingDigest,
    trainingShapes,
    development: requests.length,
    original,
    covered,
    withGuards,
    additional,
  }
}

if (import.meta.main) {
  const [input, slot, column, ...extra] = process.argv.slice(2)
  assert.equal(extra.length, 0, 'Expected [packet.json [slot [column]]]')
  const index = (s) => {
    if (s === undefined) return
    assert(/^(0|[1-9]\d*)$/.test(s), 'Expected a zero-based slot ID')
    return Number(s)
  }
  const required = slot === undefined ? undefined : { slot: index(slot), column: index(column) }
  const result = input ? compare(JSON.parse(readFileSync(input)), required) : baseline()
  console.log(JSON.stringify(result, null, 2))
}
