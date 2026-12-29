// Also account for the counterexamples and the synthetic validation set.
// Read the original trace, verify its seal, then reconstruct only those
// signatures which are not in the published training-target dictionary.
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { gunzipSync } from 'node:zlib'
import { compose } from '../compose.js'
import { decode } from '../codec.js'
import { compare } from './index.mjs'
import { digest, numeric } from './graph.mjs'
import shapes from '../results/proof-8192.shapes.json' with { type: 'json' }
import proof from '../results/proof-8192.json' with { type: 'json' }

const bytes = gunzipSync(readFileSync(process.argv[2]))
assert.equal(digest(bytes), proof.sha256)
const rows = bytes.toString('utf8').trimEnd().split('\n').map(JSON.parse)
const counts = {},
  extras = {}
for (const [split, { examples }] of Object.entries(proof.cohorts)) {
  const subset = rows.filter((r) => r.split === split)
  assert.equal(subset.length, examples)
  counts[split] = {}
  for (const [kind, i] of [
    ['target', 0],
    ['alternative', 1],
  ]) {
    const unique = new Set()
    for (const row of subset) {
      const { shape } = row.proofs[i]
      unique.add(shape)
      if (Object.hasOwn(shapes, shape) || Object.hasOwn(extras, shape)) continue
      const packet = compose(row.facts, i === 0 ? row.edges : row.alt)
      const signature = decode(packet)
        .filter(([op]) => !['edit', 'remove'].includes(op))
        .map(([op, , ...args]) => (numeric(op) ? [op] : [op, ...args]))
      assert.equal(digest(JSON.stringify(signature)), shape)
      const result = compare(packet)
      assert.equal(result.status, 'seen')
      extras[shape] = {
        signature,
        results: result.results.map(({ operations, core, matches }) => ({
          operations,
          core,
          matches,
        })),
      }
    }
    counts[split][kind] = {
      examples,
      shapes: unique.size,
      additional: [...unique].filter((s) => !(s in shapes)).sort(),
    }
  }
}
assert.equal(
  rows.length,
  Object.values(proof.cohorts).reduce((a, b) => a + b.examples, 0)
)
console.log(JSON.stringify({ proof: proof.sha256, counts, extras }, null, 2))
