// Same VM and field-binding policy as the baseline. In addition require
// exact field count and preserve order, including at undo and replay.
import { grades as legacy } from '../execute/traces.mjs'
import { createMachine } from '../../public/program.js'
function equal(a, b) {
  if (Array.isArray(b))
    return Array.isArray(a) && a.length === b.length && a.every((x, i) => equal(x, b[i]))
  return typeof b === 'number' ? Number.isFinite(a) && Math.abs(a - b) < 1e-7 : a === b
}
export function grades(source, item) {
  const r = legacy(source, item)
  if (!r.hit) return r
  if (r.mapping.includes(null)) return { ...r, hit: false, reason: 'extra input' }
  const vm = createMachine(source)
  const { id, columns } = r.reading
  const steps = [
    ...item.rows.map((row, i) => ({ row, i })),
    { i: item.rows.length - 2 },
    { row: item.rows.at(-1), i: item.rows.length - 1 },
  ]
  for (const [index, { row, i }] of steps.entries()) {
    if (row) r.mapping.forEach((j, k) => vm.set(r.form[k][1], row[j]))
    if (!(row ? vm.press(r.button) : vm.undo())) return { ...r, hit: false, reason: 'control' }
    const v = vm.view[id].value
    const observed = columns
      ? v.map((x) => (columns.length === 1 ? x[columns[0]] : columns.map((c) => x[c])))
      : v
    const expected = item.expected[i]
    if (!equal(observed, expected))
      return { ...r, hit: false, reason: 'order', example: { step: index + 1, observed, expected } }
  }
  return r
}
