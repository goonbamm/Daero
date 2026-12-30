import { loadRun, lines, read, save, jsonl } from './blind/common.mjs'
import { fileURLToPath } from 'node:url'
import assert from 'node:assert/strict'
import { createDynamics } from './planner.mjs'
const p = createDynamics(),
  out = []
for (const set of ['free', 'state', 'numeric']) {
  const dir = fileURLToPath(new URL('./results/' + set, import.meta.url))
  const run = loadRun(dir)
  const grades = lines(read(dir + '/grades.jsonl'))
  for (const { id, text } of run.rows) {
    const { specs, ...decision } = p.inspect(text)
    assert.deepEqual(specs || [], run.answers[id].dynamics)
    out.push({ set, id, ...decision, hit: grades.find((r) => r.id === id).dynamics.hit })
  }
  for (const path of ['dynamics', 'nodes']) {
    const rows = out.filter((x) => x.set === set && x.path === path)
    console.log(set, path, rows.filter((x) => x.hit).length, '/', rows.length)
  }
}
save(process.argv[2], jsonl(out))
