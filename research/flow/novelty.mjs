// node research/flow/novelty.mjs training.jsonl predictions.json > novelty.json
// Inputs are the fitted slot arrays and [{id, nodes, source, requiredSlots?}].
// Overlap is counted in training rows. Success and edge perturbations require
// separate behavioral checks. A new fingerprint alone proves neither.
import assert from 'node:assert/strict'
import { createReadStream } from 'node:fs'
import { readFile } from 'node:fs/promises'
import { createInterface } from 'node:readline'
import { pathToFileURL } from 'node:url'
import { compileSlots } from '../../public/flow-ops.js'
import { signatures } from '../decomposition/novelty.mjs'
import { graphSignatures } from '../wiring/novelty.mjs'

// Keep in sync with data.py. Exclusion is by co-occurrence, even if a metric
// is a secondary output or does not feed the displayed leaders.
const pairs = [
  ['W1', 'lo', 'mean'],
  ['W2', 'ge', 'max'],
  ['W3', 'mul', 'min'],
  ['W4', 'gt', 'count'],
  ['F1', 'two', 'max'],
  ['F2', 'two', 'count'],
  ['F3', 'leaders', 'mean'],
  ['F4', 'leaders', 'min'],
]
const filters = new Set(['lt', 'le', 'gt', 'ge'])
const reducers = new Set(['sum', 'min', 'max', 'mean', 'count'])
const rejected = (nodes) => nodes.some((n) => n.op === 'reject')
const bump = (map, key, weight) => map.set(key, (map.get(key) ?? 0) + weight)

function tags(nodes) {
  const ops = new Set(nodes.map((n) => n.op))
  if (nodes.filter((n) => n.op === 'key').length === 2) ops.add('two')
  return ops
}

// Slot 15 always determines the interaction. Other roots correspond to
// results or actions emitted by flow-ops.js or the legacy Wiring compiler.
function outputs(nodes) {
  const action = nodes[15].op
  const active = (i) => nodes[i].op !== 'none'
  if (action === 'insert') return [11, 10, 12, 14].filter(active)
  if (action === 'increase') return [10, 14, 13].filter(active)
  const used = new Set(nodes.flatMap((n) => n.args))
  return nodes.flatMap(({ op, scope }, i) => {
    if (i === 15 || !active(i) || ['input', 'param', 'done'].includes(op)) return []
    if (reducers.has(op) || op === 'floorDiv' || (!used.has(i) && scope === 'scalar')) return [i]
    return []
  })
}

// Walk explicit dependencies and implicit row filters. A count ignores the
// numeric projection. Keep its actual group keys, whose multiplicity matters.
// graphSignatures canonicalizes slot order and erases names and constants.
function slice(nodes, roots) {
  const keep = new Set()
  function visit(i) {
    if (keep.has(i)) return
    keep.add(i)
    const { op, args } = nodes[i]
    for (const j of args) {
      if (op !== 'count' || ['rows', 'key'].includes(nodes[j].op)) visit(j)
    }
    if (reducers.has(op)) {
      nodes.forEach((n, j) => {
        if (filters.has(n.op)) visit(j)
      })
    }
  }
  visit(15)
  roots.forEach(visit)
  const graph = nodes.map((n, i) => {
    if (!keep.has(i)) return null
    if (n.op === 'count') return { ...n, args: n.args.filter((j) => keep.has(j)) }
    // The expanded compiler ignores non-metric scope logits. Its fixed
    // literals and parameters both become editable numeric fields.
    if (!reducers.has(n.op)) {
      return { ...n, op: n.op === 'fixed' ? 'param' : n.op, scope: 'value' }
    }
    return n
  })
  return graphSignatures(graph).structure
}

// A result may have appeared beside other results in training. Index every
// selection of displayed roots, including alternate metric orderings. Several
// selections can share the same dependency closure, so deduplicate per row.
function trainingSlices(nodes) {
  const roots = outputs(nodes)
  const keys = new Set()
  for (let mask = 0; mask < 2 ** roots.length; mask++) {
    keys.add(
      slice(
        nodes,
        roots.filter((_, i) => mask & (1 << i))
      )
    )
  }
  return keys
}

function primary(nodes, roots) {
  switch (nodes[15].op) {
    case 'increase':
      return [] // The update itself already retains any upper guard.
    case 'toggle':
      return roots.filter((i) => nodes[i].op === 'sum')
    case 'calculate':
      return roots.slice(-1)
    default:
      return roots.slice(0, 1) // leaders if present, otherwise first metric
  }
}

export async function compare(training, predictions) {
  const targets = new Map()
  let rows = 0
  let rejectedRows = 0
  for await (const line of training) {
    if (typeof line === 'string' && !line.trim()) continue
    const nodes = typeof line === 'string' ? JSON.parse(line) : line
    assert(Array.isArray(nodes) && nodes.length === 16)
    rows++
    if (rejected(nodes)) rejectedRows++
    else {
      // Token offsets do not affect compilation. Keep literal values, units,
      // declared scopes and raw operations intact for the four original axes.
      const target = nodes.map(({ op, scope, args, unit, value }) => ({
        op,
        scope,
        args,
        unit,
        value,
      }))
      bump(targets, JSON.stringify(target), 1)
    }
  }
  assert(targets.size, 'No training programs')
  const withheld = pairs.map(([id, a, b]) => ({ id, a, b, left: 0, right: 0, both: 0 }))
  const structure = new Map()
  const logic = new Map()
  const vmStructure = new Map()
  const vmLogic = new Map()
  const minimal = new Map()
  const failedExamples = []
  let compiled = 0
  let compiledUnique = 0
  for (const [key, weight] of targets) {
    const nodes = JSON.parse(key)
    const ops = tags(nodes)
    for (const stat of withheld) {
      if (ops.has(stat.a)) stat.left += weight
      if (ops.has(stat.b)) stat.right += weight
      if (ops.has(stat.a) && ops.has(stat.b)) stat.both += weight
    }
    const source = compileSlots(nodes)
    if (!source) {
      if (failedExamples.length < 3) failedExamples.push({ nodes, weight })
      continue
    }
    const graph = graphSignatures(nodes)
    const vm = signatures(source)
    bump(structure, graph.structure, weight)
    bump(logic, graph.logic, weight)
    bump(vmStructure, vm.structure, weight)
    bump(vmLogic, vm.logic, weight)
    for (const sig of trainingSlices(nodes)) bump(minimal, sig, weight)
    compiled += weight
    compiledUnique++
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
    structures: structure.size,
    logics: logic.size,
    vmStructures: vmStructure.size,
    vmLogics: vmLogic.size,
    minimalStructures: minimal.size,
    withheld,
    withheldVerified: withheld.every(({ left, right, both }) => left && right && !both),
  }

  assert(
    Array.isArray(predictions) && new Set(predictions.map((p) => p.id)).size === predictions.length
  )
  const results = predictions.map(({ id, nodes, source, requiredSlots }) => {
    const empty = {
      id,
      predicted: false,
      structureMatches: null,
      logicMatches: null,
      vmStructureMatches: null,
      vmLogicMatches: null,
      minimalMatches: null,
      graphNovel: false,
      vmNovel: false,
      novel: false,
      minimalNovel: false,
    }
    if (!nodes || rejected(nodes)) return { ...empty, reason: 'no graph' }
    if (!source) return { ...empty, reason: 'no source' }
    const compiled = compileSlots(nodes)
    if (!compiled) return { ...empty, reason: 'compile failed' }
    if (compiled !== source) return { ...empty, reason: 'source mismatch' }
    const roots = outputs(nodes)
    const chosen = requiredSlots ?? primary(nodes, roots)
    assert(Array.isArray(chosen) && chosen.every((i) => i === 15 || roots.includes(i)))
    const minimalSignature = slice(nodes, chosen)
    const graph = graphSignatures(nodes)
    const vm = signatures(source)
    const structureMatches = structure.get(graph.structure) ?? 0
    const logicMatches = logic.get(graph.logic) ?? 0
    const vmStructureMatches = vmStructure.get(vm.structure) ?? 0
    const vmLogicMatches = vmLogic.get(vm.logic) ?? 0
    const minimalMatches = minimal.get(minimalSignature) ?? 0
    const graphNovel = !summary.failures && !structureMatches && !logicMatches
    const vmNovel = !summary.failures && !vmStructureMatches && !vmLogicMatches
    const ops = tags(nodes)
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
      pairs: withheld.filter(({ a, b }) => ops.has(a) && ops.has(b)).map((p) => p.id),
      roots: [...new Set([15, ...chosen])],
      rootSelection: requiredSlots == null ? 'primary' : 'specified',
      minimalSignature,
      minimalMatches,
      minimalNovel: !summary.failures && !minimalMatches,
    }
  })
  return {
    training: summary,
    predicted: results.filter((r) => r.predicted).length,
    unrecognized: results.filter((r) => !r.predicted).length,
    novel: results.filter((r) => r.novel).length,
    minimalNovel: results.filter((r) => r.minimalNovel).length,
    predictions: results,
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const [training, predictions] = process.argv.slice(2)
  if (!training || !predictions)
    throw Error('Usage: node novelty.mjs training.jsonl predictions.json')
  const candidates = JSON.parse(await readFile(predictions, 'utf8'))
  const lines = createInterface({ input: createReadStream(training), crlfDelay: Infinity })
  console.log(JSON.stringify(await compare(lines, candidates), null, 2))
}
