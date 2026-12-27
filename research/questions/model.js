// Live full-generation control for the pilot. Log generated source, including
// failures. Run synthetic requests only. There is no app selection here.
import assert from 'node:assert/strict'
import { basename } from 'node:path'
import { readFile } from 'node:fs/promises'
import { localModel } from '../../local-model.js'
import { hash, jsonl } from '../generation/score.js'
const cases = await jsonl(new URL('pilot.jsonl', import.meta.url))
const path = process.argv[2]
let start = performance.now(),
  row
const elapsed = () => Math.round((performance.now() - start) * 10) / 10
const threads = Number(process.env.GENLET_THREADS || 2)
const worker = localModel({
  path,
  threads,
  python: process.env.GENLET_PYTHON,
  onEvent(packet) {
    if (!packet.token) return
    assert(!packet.formula)
    row.firstToken ??= elapsed()
    row.output += packet.token
  },
})
try {
  const stats = await worker.warm()
  const file = async (name) =>
    hash(await readFile(new URL('../../examples/model/' + name, import.meta.url)))
  console.log(
    JSON.stringify({
      model: basename(path),
      threads,
      ...stats,
      instructions: await file('designer.txt'),
      grammar: await file('program.gbnf'),
    })
  )
  for (const { id, request } of cases) {
    row = { id, output: '', source: null }
    start = performance.now()
    try {
      for await (const spec of worker.generate({ text: request, full: true })) {
        row.firstValid ??= elapsed()
        row.source = spec.source
      }
    } catch {
      row.failed = true
      row.source = null
    }
    row.done = elapsed()
    console.log(JSON.stringify(row))
  }
} finally {
  worker.close()
}
