import fs from 'node:fs'
import assert from 'node:assert/strict'
const read = (path) => fs.readFileSync(new URL(path, import.meta.url), 'utf8')
const prompts = JSON.parse(read('goals.json'))
const [meta, ...runs] = (
  process.argv[2] ? fs.readFileSync(process.argv[2], 'utf8') : read('runs.jsonl')
)
  .trim()
  .split('\n')
  .map(JSON.parse)
console.log(meta)
assert.equal(runs.length, 4 * prompts.length)
const quantile = (list, q) => [...list].sort((a, b) => a - b)[Math.ceil(list.length * q) - 1]
const median = (list) =>
  (quantile(list, 0.5) + quantile(list, list.length % 2 ? 0.5 : 0.5 + 0.5 / list.length)) / 2
const metrics = []
for (const arm of [0, 1]) {
  const rows = runs.filter((r) => r.arm === arm)
  const data = {}
  for (const field of ['load', 'sync', 'ms']) {
    const vals = rows.map((r) => r[field])
    data[field] = [median(vals), quantile(vals, 0.95)]
  }
  console.log(arm, data)
  metrics.push(data)
}
const deltas = []
for (let i = 1; i <= prompts.length; i++) {
  const rows = runs.filter((r) => r.i === i)
  assert.equal(rows.map((r) => r.arm).join(''), i % 2 ? '0110' : '1001')
  const pair = [0, 1].map((arm) => rows.filter((r) => r.arm === arm))
  for (const [x, y] of pair) {
    assert.equal(x.screen, y.screen)
    assert.equal(x.message, y.message)
  }
  deltas.push(...pair[1].map((r, j) => r.ms - pair[0][j].ms))
  const [a, b] = pair.map((v) => v[0])
  console.log(
    i,
    a.message ? 'declined' : a.screen.split('\n')[0],
    b.message ? 'declined' : b.screen.split('\n')[0],
    b.route
  )
}
console.log(
  'median paired delta',
  median(deltas),
  'marginal median and p95 deltas',
  metrics[1].ms.map((v, i) => v - metrics[0].ms[i])
)
console.log(
  'page errors',
  runs.flatMap((r) => r.errors),
  'overflow',
  runs.filter((r) => r.overflow).length
)
