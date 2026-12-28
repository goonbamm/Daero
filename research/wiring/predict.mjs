import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { inferWiring } from '../../public/wiring.js'
const [goals, first] = process.argv.slice(2).map((f) => JSON.parse(readFileSync(f)))
const result = goals.map(({ id, text }) => {
  const r = first.find((r) => r.id === id && r.arm === 2)
  assert(r)
  const p = inferWiring(text)
  const direct = r.proposal === 'wiring'
  if (direct) assert.equal(p?.source, r.source, 'unattributed wiring source ' + id)
  return { id, direct, networkReturned: !!p, ...(direct ? p : { nodes: null, source: null }) }
})
console.log(JSON.stringify(result, null, 2))
