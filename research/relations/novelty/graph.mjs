// Offline inspection only. Never import expected programs into inference.
import { createHash } from 'node:crypto'
import { check, decode, fields } from '../codec.js'
import { lower } from '../lower.js'

export const digest = (s) => createHash('sha256').update(s).digest('hex')
export const numeric = (op) => op === 'num' || op === 'const'

// Preserve the original slot IDs, even when an edit or removal is interleaved
// with calculations. Published training/verify.mjs shapes omit trailing controls.
export function unpack(packet) {
  const slots = decode(packet)
  lower(packet)
  return slots.map(([op, , ...args]) => (numeric(op) ? [op] : [op, ...args]))
}

export function targets(rows, required) {
  const all = []
  for (const [slot, [op, , ...columns]] of rows.entries()) {
    if (op === 'show') all.push({ slot })
    if (op === 'table' || op === 'list')
      for (const column of new Set(columns)) all.push({ slot, column })
  }
  if (required === undefined) return all
  const query = Number.isInteger(required) ? { slot: required } : required
  const selected = all.filter(
    (r) => r.slot === query?.slot && (query.column === undefined || r.column === query.column)
  )
  check(selected.length, 'required result or displayed column not found')
  return selected
}

// For counterfactuals, never credit a side effect that is only reachable
// through the optional write guards of the selected display.
export function coreSlots(packet, required) {
  const rows = unpack(packet)
  const selected = targets(rows, required)
  check(selected.length === 1, 'choose one result')
  return [...slice(rows, selected[0], false).keys()].filter(Number.isInteger).sort((a, b) => a - b)
}

const writes = new Set(['append', 'upsert', 'register', 'appendTo'])
const effects = new Set(['guard', 'replace', 'transfer', 'acquire', 'release', 'clear'])
const groups = new Set(['gSum', 'gMean', 'gHigh', 'gLow', 'gCount'])
const unordered = new Set(['add', 'mul', 'min', 'max', 'eq', 'ne', 'and', 'or'])

// A guard may follow the result it changes. Follow the write back to those
// actions as well. A replace button can address a filtered selection.
function actions(rows) {
  const links = new Map()
  for (const [id, [op, first]] of rows.entries()) {
    if (!effects.has(op)) continue
    let root = first
    while (rows[root][0] === 'where') root = rows[root][1]
    check(writes.has(rows[root][0]), 'unsupported write owner')
    if (!links.has(root)) links.set(root, [])
    links.get(root).push(id)
  }
  return links
}

// Slice one required result. A table contributes independent projections,
// never a new combination just because a second column or view was added.
function slice(rows, target, includeEffects) {
  const links = includeEffects ? actions(rows) : new Map()
  const graph = new Map()
  const projected = new Set()
  const stored = new Set(
    rows.flatMap(([op, ...a]) => (writes.has(op) ? a.slice(op === 'appendTo' ? 1 : 0) : []))
  )
  function visit(id) {
    const [op, ...a] = rows[id]
    if (op === 'global' && !stored.has(a[0])) return visit(a[0])
    // Reusing one constant slot or making several literal slots cannot
    // establish a new dependence. Keep distinct input fields distinct.
    const key = op === 'const' || op === 'literal' ? op : id
    if (graph.has(key)) return key
    const node = { op, edges: [] }
    graph.set(key, node)
    function edge(port, to) {
      node.edges.push([port, visit(to)])
    }
    if (id === target.slot) {
      if (op === 'show') edge('scalar', a[0])
      else {
        node.op = 'project'
        edge('rows', a[0])
        edge('value', target.column)
        projected.add(target.column)
      }
    } else if (writes.has(op)) {
      if (op === 'appendTo') edge('owner', a[0])
      if (op !== 'append') edge('key', a[op === 'appendTo' ? 1 : 0])
      for (const effect of links.get(id) ?? []) edge('action', effect)
    } else if (groups.has(op)) {
      edge('rows', a[0])
      edge('by', a[1])
    } else if (op === 'lt' || op === 'le') {
      node.op = op === 'lt' ? 'gt' : 'ge'
      edge(0, a[1])
      edge(1, a[0])
    } else {
      for (const [i, source] of a.entries()) {
        edge(unordered.has(op) ? 'item' : i, source)
        if (
          i !== 0 ||
          !['where', 'top', 'bottom', 'rank', 'count', 'sum', 'mean', 'high', 'low'].includes(op)
        )
          projected.add(source)
      }
    }
    return key
  }
  visit(target.slot)
  // Stored columns only matter when read from this slice. Membership
  // distinguishes a recorded value from a live reference of the same type.
  for (const [id, node] of graph) {
    if (typeof id !== 'number') continue
    const [op, ...a] = rows[id]
    if (writes.has(op)) {
      for (const field of a.slice(op === 'append' ? 0 : op === 'appendTo' ? 2 : 1))
        if (graph.has(field)) node.edges.push(['stored', field])
    } else if (groups.has(op)) {
      const active = a.slice(2).filter((field) => graph.has(field))
      for (const field of active) node.edges.push(['measure', field])
      if (!active.length && !(op === 'gCount' && projected.has(id))) node.op = 'group'
    }
  }
  return graph
}

// Refine anonymous vertex classes using both directions and argument ports.
// A singleton partition gives an exact canonical numbering of this slice.
// For unresolved symmetry never use a missing match to claim novelty.
function fingerprint(graph) {
  const ids = [...graph.keys()]
  const inverse = new Map(ids.map((id) => [id, []]))
  for (const [id, node] of graph)
    for (const [port, to] of node.edges) inverse.get(to).push([port, id])
  const classify = (keys) => {
    const items = [...new Set(keys)].sort()
    return keys.map((key) => items.indexOf(key))
  }
  let colors = classify(ids.map((id) => graph.get(id).op))
  for (let i = 0; i < ids.length; i++) {
    const color = new Map(ids.map((id, j) => [id, colors[j]]))
    const edges = (xs) => xs.map(([p, k]) => JSON.stringify([p, color.get(k)])).sort()
    const keys = ids.map((id) => {
      const node = graph.get(id)
      return JSON.stringify([color.get(id), node.op, edges(node.edges), edges(inverse.get(id))])
    })
    const refined = classify(keys)
    const n = new Set(refined).size
    if (n === new Set(colors).size)
      return { hash: digest(JSON.stringify(keys.sort())), ambiguous: n !== ids.length }
    colors = refined
  }
  throw Error('graph refinement did not stabilize')
}

export function describe(rows, target) {
  const full = slice(rows, target, true)
  const coreGraph = slice(rows, target, false)
  const core = fingerprint(coreGraph)
  const guarded = fingerprint(full)
  const operations = [...coreGraph.values()]
    .map((node) => node.op)
    .filter(
      (op) => !fields.has(op) && !['const', 'literal', 'project', 'show', 'global'].includes(op)
    )
    .sort()
  return {
    ...target,
    core: core.hash,
    guarded: guarded.hash,
    ambiguous: core.ambiguous || guarded.ambiguous,
    operations,
    dependencies: [...full.keys()].filter(Number.isInteger).sort((a, b) => a - b),
  }
}
