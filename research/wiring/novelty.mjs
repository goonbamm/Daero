// node research/wiring/novelty.mjs training.jsonl predictions.json > novelty.json
// Each training line is a complete node array, each prediction is {id,nodes,source}.
// Measure overlap, not functional correctness. All match counts are training rows.
import assert from 'node:assert/strict'
import { createReadStream } from 'node:fs'
import { readFile } from 'node:fs/promises'
import { createInterface } from 'node:readline'
import { pathToFileURL } from 'node:url'
import { compileWiring } from '../../public/wiring-compiler.js'
import { signatures } from '../decomposition/novelty.mjs'

const commutative = new Set(['add', 'mul', 'lo', 'hi'])
const filters = new Set(['ge', 'gt', 'le', 'lt'])
const reducers = new Set(['sum', 'mean', 'min', 'max', 'count'])
const active = (node) => node && node.op !== 'none'
const rejected = (nodes) => nodes.some((n) => n?.op === 'reject')

// Canonicalize a small directed graph whose vertices have op/scope labels.
// Refine equally labeled vertices by their neighbors. For remaining ties,
// individualize one vertex at a time and take the least serialization. Truly
// interchangeable vertices with identical incident edges need only one trial.
function canonical(labels, edges) {
  const ids = labels.map((_, i) => i)
  const incident = ids.map(() => [])
  for (const [from, to, port] of edges) {
    incident[from].push(['out', port, to])
    incident[to].push(['in', port, from])
  }
  const key = (id, colors) =>
    JSON.stringify(incident[id].map(([dir, port, other]) => [dir, port, colors[other]]).sort())
  const twins = ids.map((id) => key(id, ids))
  const split = (group, label) => {
    const parts = Map.groupBy(group, label)
    return [...parts.keys()].sort().map((k) => parts.get(k))
  }
  function visit(groups) {
    const colors = []
    for (;;) {
      groups.forEach((group, i) => group.forEach((id) => (colors[id] = i)))
      const refined = groups.flatMap((group) =>
        group.length === 1 ? [group] : split(group, (id) => key(id, colors))
      )
      if (refined.length === groups.length) break
      groups = refined
    }
    const tied = groups.findIndex((g) => g.length > 1)
    if (tied === -1) {
      return JSON.stringify([
        groups.map(([id]) => labels[id]),
        edges.map(([from, to, port]) => [colors[from], colors[to], port]).sort(),
      ])
    }
    const group = groups[tied]
    const seen = new Set()
    let best
    for (const id of group) {
      if (seen.has(twins[id])) continue
      seen.add(twins[id])
      const next = groups.slice()
      next.splice(
        tied,
        1,
        [id],
        group.filter((v) => v !== id)
      )
      const result = visit(next)
      if (best === undefined || result < best) best = result
    }
    return best
  }
  return visit(split(ids, (id) => labels[id]))
}

// Keep every occurrence and repeated edge. Units, field names, values, text
// positions and unused slots are deliberately invisible. The independent
// compiled VM fingerprint below also checks implicit computation and effects.
export function graphSignatures(nodes) {
  assert(Array.isArray(nodes) && nodes.length <= 16 && !rejected(nodes))
  const labels = []
  const edges = []
  const index = new Map()
  for (const [i, node] of nodes.entries()) {
    if (!active(node)) continue
    const { op, scope, args = [] } = node
    assert(typeof op === 'string' && typeof scope === 'string' && Array.isArray(args))
    const id = labels.length
    labels.push(op + '/' + scope)
    for (const [port, arg] of args.entries()) {
      assert(index.has(arg), 'Expected an earlier active argument at slot ' + i)
      // Count always counts rows regardless of the projected input.
      if (op !== 'count') edges.push([id, index.get(arg), commutative.has(op) ? 0 : port])
    }
    index.set(i, id)
  }
  assert(labels.length)
  // All filters are ANDed upstream of every reduction, irrespective of order.
  const predicates = [...index.keys()].filter((i) => filters.has(nodes[i].op))
  for (const [i, id] of index) {
    if (reducers.has(nodes[i].op)) {
      for (const j of predicates) edges.push([id, index.get(j), 'filter'])
    }
  }
  return {
    structure: canonical(labels, edges),
    logic: JSON.stringify([...new Set(labels)].sort()),
  }
}

const pairs = [
  ['lo', 'mean'],
  ['ge', 'max'],
  ['mul', 'min'],
  ['discount', 'div'],
  ['hi', 'group'],
  ['sub', 'mean'],
  ['gt', 'count'],
  ['markup', 'floorDiv'],
]

function features(nodes) {
  const tags = new Set()
  for (const n of nodes) {
    if (!active(n)) continue
    tags.add(n.op)
    if (n.scope === 'group') tags.add('group')
  }
  return tags
}

const bump = (map, key, weight) => map.set(key, (map.get(key) ?? 0) + weight)

function fingerprint(counts, sig, weight) {
  bump(counts.structure, sig.structure, weight)
  bump(counts.logic, sig.logic, weight)
}

// Compile once per *exact* target. Multiplicities apply to both independent
// comparisons. Never erase units before compiling since they can change VM guards.
export async function compare(training, predictions) {
  const targets = new Map()
  let rows = 0,
    rejectedRows = 0
  for await (const line of training) {
    if (typeof line === 'string' && !line.trim()) continue
    const nodes = typeof line === 'string' ? JSON.parse(line) : line
    assert(Array.isArray(nodes) && nodes.length === 16, 'Expected 16 node slots per target')
    rows++
    if (rejected(nodes)) {
      rejectedRows++
      continue
    }
    const key = nodes.map((n) =>
      active(n) ? [n.op, n.scope, n.unit, n.args ?? [], n.value] : null
    )
    bump(targets, JSON.stringify(key), 1)
  }
  assert(targets.size > 0, 'No training programs')
  const graph = { structure: new Map(), logic: new Map() }
  const vm = { structure: new Map(), logic: new Map() }
  const withheld = pairs.map(([a, b], i) => ({
    id: 'T0' + (i + 1),
    a,
    b,
    left: 0,
    right: 0,
    both: 0,
  }))
  let compiled = 0,
    compiledUnique = 0
  const failedExamples = []
  for (const [key, weight] of targets) {
    const nodes = JSON.parse(key).map((item) => {
      if (!item) return { op: 'none' }
      const [op, scope, unit, args, value] = item
      return { op, scope, unit: unit ?? undefined, args, value }
    })
    const tags = features(nodes)
    for (const stat of withheld) {
      if (tags.has(stat.a)) stat.left += weight
      if (tags.has(stat.b)) stat.right += weight
      if (tags.has(stat.a) && tags.has(stat.b)) stat.both += weight
    }
    const source = compileWiring(nodes)
    if (!source) {
      if (failedExamples.length < 3) failedExamples.push({ weight, nodes })
      continue
    }
    fingerprint(graph, graphSignatures(nodes), weight)
    fingerprint(vm, signatures(source), weight)
    compiledUnique++
    compiled += weight
  }
  const programs = rows - rejectedRows
  const summary = {
    rows,
    rejected: rejectedRows,
    programs,
    uniqueTargets: targets.size,
    compiled,
    compiledUnique,
    failures: programs - compiled,
    failuresUnique: targets.size - compiledUnique,
    failedExamples,
    structures: graph.structure.size,
    logics: graph.logic.size,
    vmStructures: vm.structure.size,
    vmLogics: vm.logic.size,
    withheld,
    withheldVerified: withheld.every(({ left, right, both }) => left > 0 && right > 0 && !both),
  }

  assert(
    Array.isArray(predictions) && new Set(predictions.map((p) => p.id)).size === predictions.length
  )
  const results = predictions.map(({ id, nodes, source }) => {
    const empty = {
      id,
      predicted: false,
      structureMatches: null,
      logicMatches: null,
      vmStructureMatches: null,
      vmLogicMatches: null,
      graphNovel: false,
      vmNovel: false,
      novel: false,
    }
    if (!nodes || rejected(nodes)) return { ...empty, reason: 'no graph' }
    if (!source) return { ...empty, reason: 'no source' }
    const generated = compileWiring(nodes)
    if (!generated) return { ...empty, reason: 'compile failed' }
    if (generated !== source) return { ...empty, reason: 'source mismatch' }
    const graphSig = graphSignatures(nodes)
    const vmSig = signatures(source)
    const structureMatches = graph.structure.get(graphSig.structure) ?? 0
    const logicMatches = graph.logic.get(graphSig.logic) ?? 0
    const vmStructureMatches = vm.structure.get(vmSig.structure) ?? 0
    const vmLogicMatches = vm.logic.get(vmSig.logic) ?? 0
    // Only compilable targets are indexed. Any omission blocks novelty claims.
    const graphNovel = !structureMatches && !logicMatches && !summary.failures
    const vmNovel = !vmStructureMatches && !vmLogicMatches && !summary.failures
    const tags = features(nodes)
    return {
      id,
      predicted: true,
      structureMatches,
      logicMatches,
      vmStructureMatches,
      vmLogicMatches,
      graphNovel,
      vmNovel,
      novel: graphNovel && vmNovel,
      pairs: withheld.filter(({ a, b }) => tags.has(a) && tags.has(b)).map((p) => p.id),
    }
  })
  return {
    training: summary,
    predicted: results.filter((p) => p.predicted).length,
    unrecognized: results.filter((p) => !p.predicted).length,
    novel: results.filter((p) => p.novel).length,
    predictions: results,
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const [training, predictions] = process.argv.slice(2)
  if (!training || !predictions)
    throw Error('Usage: node novelty.mjs training.jsonl predictions.json')
  // readline starts emitting immediately. Subscribe without awaiting other I/O.
  const candidates = JSON.parse(await readFile(predictions, 'utf8'))
  const lines = createInterface({ input: createReadStream(training), crlfDelay: Infinity })
  console.log(JSON.stringify(await compare(lines, candidates), null, 2))
}
