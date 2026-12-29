import { readFileSync } from 'node:fs'
import { check } from '../codec.js'
import { describe, digest, targets, unpack } from './graph.mjs'
export { mutations } from './mutations.mjs'

// This is the published training *target* manifest. Importing verify.mjs
// directly would regenerate data and write files. Use its frozen output.
const archive = readFileSync(new URL('../results/proof-8192.shapes.json', import.meta.url))
export const trainingDigest = digest(archive)
check(
  trainingDigest === '4da0dbb36c67021f664a0762d9a35207976df24218ece4f88315d2c02a8c22ff',
  'unexpected training manifest'
)
const catalog = Object.entries(JSON.parse(archive))
export const trainingShapes = catalog.length
const core = new Map()
const guarded = new Map()
function record(index, key, id) {
  if (!index.has(key)) index.set(key, new Set())
  index.get(key).add(id)
}
for (const [id, rows] of catalog) {
  check(digest(JSON.stringify(rows)) === id, 'invalid training signature')
  const outputs = targets(rows)
  check(outputs.length, 'training shape without a result')
  for (const target of outputs) {
    const view = describe(rows, target)
    record(core, view.core, id)
    record(guarded, view.guarded, id)
  }
}

export function normalize(packet, required) {
  const rows = unpack(packet)
  return targets(rows, required).map((t) => describe(rows, t))
}

// An explicitly requested, absent projection is only a structural candidate.
// Without a target, extra decorative results must never earn credit.
export function compare(packet, required) {
  const results = normalize(packet, required).map((view) => ({
    ...view,
    matches: [...(core.get(view.core) ?? [])].sort(),
    guardedMatches: [...(guarded.get(view.guarded) ?? [])].sort(),
  }))
  let status = 'review'
  if (results.length && results.every((r) => r.matches.length)) status = 'seen'
  else if (
    required !== undefined &&
    results.length === 1 &&
    results[0].operations.length >= 2 &&
    !results[0].ambiguous
  )
    status = 'candidate'
  return { status, results }
}
