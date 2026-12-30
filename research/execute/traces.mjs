import { testProgram } from '../intent-data/grade.mjs'
import { unpack, targets, describe } from '../relations/novelty/graph.mjs'
export function grades(source, row) {
  const steps = row.rows.map((input, i) => ({ row: input, expected: row.expected[i] }))
  const replay = [...steps, { op: 'undo', expected: row.expected.at(-2) }, steps.at(-1)]
  return testProgram(
    source,
    { fields: row.fields, outputs: [row.output] },
    { side: 0, runs: [replay] }
  )
}
export function core(packet) {
  const rows = unpack(packet)
  // The final value projection includes the write, grouping and expression,
  // while an additional key projection by itself is not a new calculation.
  const last = targets(rows).at(-1)
  const { core, ambiguous } = describe(rows, last)
  return { core, ambiguous }
}
