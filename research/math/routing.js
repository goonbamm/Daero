// Exposed replay. No microphone, timing or new generalization claim here.
import assert from 'node:assert/strict'
import { readFileSync, readdirSync } from 'node:fs'
import { createPlanner } from '../../public/plan.js'
import { proposalFor } from '../../public/schema.js'
import { createQuantityPlanner, designQuantities } from '../../public/quantities.js'
import { grade } from './check.js'
const read = (path) =>
  readFileSync(new URL(path, import.meta.url), 'utf8')
    .trim()
    .split('\n')
    .map(JSON.parse)
const rows = read('../results/math/dmath-typed.jsonl')
  .slice(1)
  .filter((r) => r.group === 'primary')
const base = createPlanner()
const next = createQuantityPlanner()
const hit = (specs) => proposalFor(specs)?.features.includes('learned:quantities') === true
const success = (row, source) => !grade(row, source).reason
const primary = []
for (const r of rows) {
  const prediction = designQuantities(r.request)
  const prior = base.planner(r.request)
  const specs = next.planner(r.request)
  const app = hit(specs) ? specs[0].source : null
  const direct = prediction ? success(r, prediction.source) : false
  const ok = success(r, app)
  if (prediction) assert.equal(direct, !r.check.learned.reason, 'standalone choice ' + r.id)
  if (app) assert.equal(ok, direct, 'route ' + r.id)
  if (process.argv.includes('--verbose') && r.check.rank === 1 && !ok)
    console.log(r.id, prior?.[0].type, prediction ? 'routed away' : 'declined', r.request)
  primary.push({ app: !!app, direct, ok })
}
let changed = 0,
  added = 0,
  unchanged = 0
const prompts = new Set()
for (const directory of ['generation', 'goals', 'questions', 'sprint', 'purpose/corpus']) {
  const path = '../' + directory + '/'
  const files = readdirSync(new URL(path, import.meta.url))
    .filter((f) => f.endsWith('.jsonl'))
    .sort()
  for (const file of files)
    for (const row of read(path + file))
      if (typeof row.request === 'string') prompts.add(row.request)
}
for (const request of prompts) {
  const prior = base.planner(request)
  const specs = next.planner(request)
  if (JSON.stringify(specs) === JSON.stringify(prior)) {
    if (prior) unchanged++
    continue
  }
  assert.ok(hit(specs))
  if (prior) changed++
  else added++
  if (process.argv.includes('--verbose')) console.log(prior?.[0]?.type ?? '+', request)
}
const total = (field) => primary.filter((r) => r[field]).length
console.log(
  'Word problems',
  rows.length,
  'opened',
  total('app'),
  'passed',
  total('ok'),
  'standalone',
  total('direct')
)
console.log(
  'Prior requests',
  prompts.size,
  'same recognized',
  unchanged,
  'new',
  added,
  'changed',
  changed
)

if (process.argv.includes('--check')) {
  assert.equal(rows.length, 254)
  assert.equal(total('app'), 254)
  assert.equal(total('direct'), 199)
  assert.equal(total('ok'), 199)
  assert.equal(changed, 0, 'review any changed legacy result')
  assert.equal(added, 0, 'review any new legacy result')
  assert.equal(prompts.size, 617, 'recount and document changes in the comparison set')
}
