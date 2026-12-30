// A single binding for every output and input across all prefixes and undo.
// No inference imports. The same method is used for both archived offers.
import assert from 'node:assert/strict'
import { join } from 'node:path'
import { createMachine } from '../../../public/program.js'
import { archive, lines, loadRun, read, sha } from './common.mjs'
import { report } from './report.mjs'

function equal(a, b) {
  if (Array.isArray(b))
    return Array.isArray(a) && a.length === b.length && a.every((x, i) => equal(x, b[i]))
  return typeof b === 'number' ? Number.isFinite(a) && Math.abs(a - b) < 1e-7 : a === b
}
function* bindings(fields, actual, selected = []) {
  if (selected.length === fields.length) {
    yield selected
    return
  }
  for (const x of actual)
    if (x.kind === fields[selected.length] && !selected.includes(x))
      yield* bindings(fields, actual, [...selected, x])
}
function grade(specs, item) {
  if (specs.length !== 1 || specs[0].type !== 'program') return { hit: false, reason: 'no program' }
  const { source } = specs[0]
  const view = createMachine(source).view
  const inputs = view.filter((x) =>
    ['text', 'num', 'time', 'date', 'check', 'pick', 'range'].includes(x.kind)
  )
  if (inputs.length !== item.fields.length) return { hit: false, reason: 'input count' }
  const steps = item.rows.map((row, i) => ({ row, i }))
  steps.push({ i: item.rows.length - 2 }, { row: item.rows.at(-1), i: item.rows.length - 1 })
  let reason = 'input or output shape'
  for (const fields of bindings(item.fields, inputs)) {
    // Swapping the values of two named numeric inputs must not repair a wrong edge.
    if (item.labels && !fields.every((f, k) => item.labels[k].includes(f.label))) continue
    for (const button of view.filter((x) => x.kind === 'button')) {
      const m = createMachine(source)
      let candidates = [
        ...bindings(
          item.outputs,
          view.filter((v) => !v.interactive)
        ),
      ]
      if (!candidates.length) continue
      for (const { row, i } of steps) {
        if (
          !(row ? fields.every((f, k) => m.set(f.label, row[k])) && m.press(button.id) : m.undo())
        ) {
          candidates = []
          reason = 'control'
          break
        }
        candidates = candidates.filter((out) =>
          out.every((x, k) => equal(m.view[x.id].value, item.expected[i][k]))
        )
        if (!candidates.length) {
          reason = 'output mismatch at prefix ' + (i + 1)
          break
        }
      }
      if (candidates.length)
        return {
          hit: true,
          reason: 'all prefixes, undo and replay',
          fields: fields.map((x) => x.label),
          outputs: candidates[0].map((x) => x.label),
        }
    }
  }
  return { hit: false, reason }
}

const [dir, source] = process.argv.slice(2)
const run = loadRun(dir),
  raw = read(source),
  items = lines(raw)
assert.deepEqual(
  items.map(({ id, text }) => ({ id, text })),
  run.rows
)
for (const item of items) {
  const { fields, outputs, rows, expected } = item
  if (fields.length > 1) assert(item.labels?.length === fields.length)
  assert(fields.length > 0 && fields.length <= 5 && rows.length >= 4)
  assert(rows.every((r) => r.length === fields.length))
  assert(outputs.every((o) => ['table', 'show'].includes(o)))
  assert(expected.length === rows.length && expected.every((x) => x.length === outputs.length))
  assert(outputs.length >= 2 || (outputs[0] === 'table' && expected.at(-1)[0][0].length >= 3))
}
const gold = new Map(items.map((x) => [x.id, x]))
archive(join(dir, 'records.jsonl'), raw)
report(dir, run, { records: sha(raw) }, (id, specs) => grade(specs, gold.get(id)))
