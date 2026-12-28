// Investigate the coarse VM logic collision for T01. Keep the original verdict.
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { signatures } from '../decomposition/novelty.mjs'
import { compileWiring } from '../../public/wiring-compiler.js'
const { source } = JSON.parse(
  readFileSync(new URL('targeted-predictions.json', import.meta.url))
).find((row) => row.id === 'T01')
const prediction = signatures(source)
const matches = []
const rows = readFileSync(process.argv[2], 'utf8').trim().split('\n')
for (const [index, row] of rows.entries()) {
  // The shared signature must at least contain the mean operator.
  if (!row.includes('"mean"')) continue
  const nodes = JSON.parse(row)
  const program = compileWiring(nodes)
  if (!program) continue
  const sig = signatures(program)
  if (prediction.logic === sig.logic)
    matches.push({
      row: index + 1,
      nodes: nodes.map((n, i) => ({ i, ...n })).filter((n) => n.op !== 'none'),
      program,
      sameStructure: prediction.structure === sig.structure,
    })
}
assert.equal(matches.length, 1)
console.log(JSON.stringify({ logic: prediction.logic, matches }, null, 2))
