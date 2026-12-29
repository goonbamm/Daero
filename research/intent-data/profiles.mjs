// Describe operations and direct wiring used by the required output.
// These coverage counts cannot establish novelty, let alone correctness.
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { fields, encode } from '../relations/codec.js'
import { targets, unpack, describe } from '../relations/novelty/graph.mjs'
import { trainingDigest } from '../relations/novelty/index.mjs'
import { byID, lines, save, sha, read } from './catalog.mjs'
import { jsonl, resultDir } from './export.mjs'
const root = process.argv[2]
const legacy = readFileSync(new URL('../relations/results/proof-8192.shapes.json', import.meta.url))
assert.equal(sha(legacy), trainingDigest)
const old = Object.values(JSON.parse(legacy))
const blocked = new Set([
  ...fields,
  'const',
  'literal',
  'show',
  'list',
  'table',
  'global',
  'guard',
  'edit',
  'remove',
])
const symmetric = new Set(['add', 'mul', 'min', 'max', 'and', 'or', 'eq', 'ne'])
const normalized = (op) => (op === 'lt' ? 'gt' : op === 'le' ? 'ge' : op)
const unique = (xs) => [...new Set(xs)].sort()
function classify(rows, f) {
  const active = new Set(f.dependencies)
  const ops = [],
    edges = []
  // Only read active direct pointers, omitting view/field/literal/guard slots.
  for (const i of active) {
    const [raw, ...args] = rows[i]
    if (blocked.has(raw)) continue
    const op = normalized(raw)
    ops.push(op)
    if (['lt', 'le'].includes(raw)) args.reverse()
    const parent = (j) => op + '@' + (symmetric.has(op) ? '*' : j)
    for (const [j, ref] of args.entries()) {
      if (!active.has(ref) || blocked.has(rows[ref][0])) continue
      edges.push(parent(j) + '<-' + normalized(rows[ref][0]))
    }
  }
  return { operations: unique(ops), edges: unique(edges), core: f.core, ambiguous: f.ambiguous }
}
const oldRows = old.flatMap((rows) => targets(rows).map((t) => classify(rows, describe(rows, t))))
const oldEdges = unique(oldRows.flatMap((r) => r.edges)),
  oldOps = unique(oldRows.flatMap((r) => r.operations))
const devCores = new Map()
const summaries = {}
const log = {
  legacy: {
    shapes: old.length,
    projections: oldRows.length,
    distinct: unique(oldRows.map((r) => r.core)).length,
    ops: oldOps,
    links: oldEdges,
  },
}
const coreCount = (xs) => unique(xs.map((r) => r.core)).length
const issues = new Set()
for (const part of ['dev', 'train']) {
  const dir = join(root, part)
  const manifest = JSON.parse(read(resultDir, part + '-manifest.json'))
  for (const [k, h] of Object.entries(manifest.sha256)) assert.equal(sha(read(dir, k)), h)
  const pairs = jsonl(dir, 'cases.jsonl')
  const labels = byID(jsonl(dir, 'targets.jsonl'))
  const seen = byID(jsonl(dir, 'requests.jsonl'))
  const sameShape = [],
    matches = []
  const cases = pairs.flatMap(({ scene, solutions, differences }) => {
    if (solutions[0].fingerprint.at(-1).core === solutions[1].fingerprint.at(-1).core)
      sameShape.push(scene.id)
    return solutions.map(({ slots, fingerprint, side, counterexamples }) => {
      const rows = unpack(encode(scene.title, slots))
      const required = fingerprint.at(-1)
      const info = classify(rows, required)
      const key = scene.id + '-' + side
      const overlap = devCores.get(info.core) || []
      if (part === 'dev') devCores.set(info.core, [...overlap, key])
      else if (overlap.length) {
        issues.add(scene.id)
        matches.push({ dev: overlap, train: key })
      }
      const outside = info.edges.filter((e) => !oldEdges.includes(e))
      return {
        root: scene.id,
        side,
        slots: slots.length,
        ...info,
        firstDifference: differences[0],
        outsideLegacy: outside,
        alternatives: counterexamples.map((c) => c.why),
      }
    })
  })
  const prior = unique(oldRows.map((r) => r.core))
  const fresh = cases.filter((r) => !r.ambiguous && !prior.includes(r.core))
  const ops = unique(cases.flatMap((r) => r.operations))
  const links = unique(cases.flatMap((r) => r.edges))
  const outside = links.filter((e) => !oldEdges.includes(e))
  const knownLinks = outside.filter((e) =>
    e
      .split(/@|<-/)
      .filter((_, i) => i !== 1)
      .every((op) => oldOps.includes(op))
  )
  const split = {
    operations: ops,
    uniqueLinks: links.length,
    linksAbsentFromLegacy: outside,
    ofKnownOperations: knownLinks,
    sameShapePairs: sameShape,
    matches,
    resolvedOutsideWithNewLink: coreCount(fresh.filter((x) => x.outsideLegacy.length)),
    lengths: {},
    sha256: sha(lines(cases)),
  }
  save(dir, 'profiles.jsonl', lines(cases))
  for (const kind of ['build', 'ask', 'limit']) {
    const xs = [...labels.values()]
      .filter((t) => t.action === kind)
      .map((t) => seen.get(t.id).text.length)
      .sort((a, b) => a - b)
    split.lengths[kind] = {
      n: xs.length,
      min: xs[0],
      median: xs[Math.ceil(0.5 * xs.length) - 1],
      p95: xs[Math.ceil(0.95 * xs.length) - 1],
      max: xs.at(-1),
    }
  }
  if (part === 'train') {
    // Conservative sensitivity set. Exclude all eight first turns for any
    // shared value projection, never just one side of a request.
    const examples = jsonl(dir, 'examples.jsonl').filter(
      (x) => !issues.has(labels.get(sha(x.input).slice(0, 20)).root)
    )
    const remaining = cases.filter((t) => !issues.has(t.root))
    assert(remaining.every((t) => !devCores.has(t.core)))
    assert.equal(examples.length, 8 * (pairs.length - issues.size))
    split.isolated = {
      skip: [...issues],
      records: examples.length,
      forms: coreCount(remaining),
      resolved: coreCount(remaining.filter((r) => !r.ambiguous)),
      sha256: sha(lines(examples)),
    }
    save(dir, 'isolated-examples.jsonl', lines(examples))
  }
  log[part] = split
  summaries[part] = {
    links: links.length,
    newLinks: outside.length,
    knownLinks: knownLinks.length,
    sameShape,
    overlap: matches,
    isolated: split.isolated,
  }
}
save(root, 'profile-report.json', JSON.stringify(log, null, 2) + '\n')
console.log('legacy', old.length, oldRows.length, log.legacy.distinct, 'edges', oldEdges.length)
console.log(summaries)
