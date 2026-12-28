// Apply the same structural comparison to references and passing saved apps.
// Input is one header with tasks, followed by the original training node arrays.
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { createInterface } from 'node:readline'
import { compare } from '../../flow/novelty.mjs'
import { compileSlots } from '../../../public/flow-ops.js'
import { score } from '../projection/judge.mjs'

const lines = createInterface({ input: process.stdin, crlfDelay: Infinity })[Symbol.asyncIterator]()
const header = JSON.parse((await lines.next()).value)
const inputs = header.map(({ id, goal, nodes, source, reference }) => {
  if (reference) {
    assert.equal(source, undefined)
    source = compileSlots(nodes)
  }
  assert.equal(score(goal, { nodes, source }).verdict, 'pass', id)
  // Keep every requested result, including in a two-statistic request.
  const requiredSlots = nodes.flatMap(({ op }, i) => (goal.metrics.includes(op) ? [i] : []))
  assert.deepEqual(requiredSlots.map((i) => nodes[i].op).sort(), [...goal.metrics].sort())
  return { id, nodes, source, requiredSlots }
})
const { training, predictions } = await compare(lines, inputs)
const baseline = JSON.parse(readFileSync(new URL('../../flow/novelty.json', import.meta.url)))
assert.deepEqual(training, baseline.training)
assert(training.withheldVerified && training.failures === 0)
for (const [i, result] of predictions.entries()) {
  const { id, requiredSlots } = inputs[i]
  assert.equal(result.id, id)
  assert(result.predicted)
  assert.deepEqual(result.roots, [15, ...requiredSlots])
}
console.log(JSON.stringify({ training, predictions }))
