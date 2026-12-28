import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { inferFlow } from '../../public/flow.js'
import { inferWiring } from '../../public/wiring.js'
const result = []
for (const group of ['open', 'targeted']) {
  const read = (s) => JSON.parse(readFileSync(new URL(group + s + '.json', import.meta.url)))
  const first = read('-first')
  for (const { id, text } of read('')) {
    const row = first.find((r) => r.id === id && r.name === 'flow')
    const prior = first.find((r) => r.id === id && r.name === 'wiring')
    if (prior.proposal === 'wiring') assert.equal(inferWiring(text)?.source, prior.source, id)
    const prediction = inferFlow(text)
    const direct = row.proposal === 'flow'
    if (direct) assert.equal(prediction?.source, row.source, id)
    result.push({
      id,
      group,
      direct,
      returned: !!prediction,
      ...(direct ? prediction : { nodes: null, source: null }),
    })
  }
}
assert.equal(new Set(result.map((r) => r.id)).size, 48)
console.log(JSON.stringify(result, null, 2))
