import assert from 'node:assert/strict'
import { decode } from '../codec.js'
import { lower } from '../lower.js'
import { compare, mutations } from '../novelty/index.mjs'
import { coreSlots } from '../novelty/graph.mjs'
import { execute } from './action.mjs'
import { sha } from './mask.mjs'

// Fix these BEFORE assignment. Multiple operators in one cell are equivalent
// defenses of one dependency. Every separate cell must have its own witness.
export const prescribed = {
  H1: [['upsert'], ['high']],
  H2: [['gSum'], ['gt', 'lt'], ['where']],
  H3: [['gSum'], ['ge', 'le'], ['where'], ['mean']],
  H4: [['elapsed'], ['sub'], ['gSum']],
  H5: [['gSum'], ['min']],
  H6: [['min'], ['gSum']],
  H7: [['lt', 'gt', 'le', 'ge'], ['where']],
  H8: [['gMean'], ['bottom']],
}

// The author specifies what the result means before inference. The blinded
// reviewer maps the returned UI label and the 0-based *display* column.
// Never search across displays for a more creditable computation.
function projection(packet, { label, column }) {
  const rows = decode(packet)
  const places = rows.flatMap(([op, name], slot) =>
    ['list', 'table', 'show'].includes(op) && name === label ? [slot] : []
  )
  assert.equal(places.length, 1)
  const slot = places[0]
  const [kind, , , ...columns] = rows[slot]
  if (kind === 'show') {
    assert(column == null)
    return { slot }
  }
  const pos = kind === 'table' ? column : 0
  assert(Number.isInteger(pos) && pos >= 0 && pos < columns.length)
  assert(kind === 'table' || column == null)
  return { slot, column: columns[pos] }
}
function changesValue(event, script, focus) {
  if (event.pass || event.name !== focus.label) return false
  const options = script[event.index][3] ?? {}
  if (focus.column == null) return true
  const j = options.columns ? options.columns.indexOf(focus.column) : focus.column
  if (j < 0) return false
  const values = (rows) => {
    assert(Array.isArray(rows) && rows.every((r) => Array.isArray(r) && j < r.length))
    const col = rows.map((r) => JSON.stringify(r[j]))
    return options.unordered ? col.sort() : col
  }
  return JSON.stringify(values(event.actual)) !== JSON.stringify(values(event.expected))
}

export function inspect(packet, binding, requirements, familiar = {}) {
  const { vm, focus } = binding
  assert(focus?.label && requirements.length)
  assert(execute(lower(packet).source, vm).pass)
  assert(vm.some(([cmd, name]) => cmd === 'expect' && name === focus.label))
  const target = projection(packet, focus)
  const {
    status,
    results: [view],
  } = compare(packet, target)
  const slots = coreSlots(packet, target)
  const variants = mutations(packet, target)
  const eligible = variants.filter((v) => slots.includes(v.change.slot))
  const tests = eligible.map(({ change, source }) => {
    const { pass, reason, events } = execute(source, vm)
    const failures = reason === 'value' ? events.filter((e) => changesValue(e, vm, focus)) : []
    return { change, sourceHash: sha(source), outcome: pass ? 'unchanged' : reason, failures }
  })
  const witnesses = requirements.map((group) =>
    tests.flatMap((t, i) => (group.includes(t.change.from) && t.failures.length ? [i] : []))
  )
  const proven = witnesses.every((xs) => xs.length)
  const priorExamples = familiar[view.core] ?? []
  return {
    status,
    target,
    view,
    priorExamples,
    requirements,
    witnesses,
    tests,
    proven,
    novel: status === 'candidate' && proven,
  }
}
