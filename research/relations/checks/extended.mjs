// All controls share the same extraction, admissible plans and execution judge.
// Learnt weights and seeds are read only. The archived calibrations are fixed.
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { questions, read, capture } from './evaluate.mjs'
import { readRequest } from '../arguments.js'
import { expand, order } from '../candidates.js'
import { preferKey } from '../suffix.js'
import { loadSelector } from '../score.js'
import { createPlanner } from '../planner.js'
const { results } = JSON.parse(
  readFileSync(new URL('../results/aligned/trial-8192.json', import.meta.url))
)
const dir = process.argv[2]
assert(dir, 'Pass the directory holding the extracted aligned models')
const all = [{ name: 'rule' }, { name: 'suffix', suffix: true }]
for (const { kind, seed, weight, modelSha256 } of results) {
  const raw = readFileSync(join(dir, [kind, '8192', seed].join('-') + '.json'))
  assert.equal(createHash('sha256').update(raw).digest('hex'), modelSha256)
  const scorer = loadSelector(JSON.parse(raw))
  all.push({ name: kind + seed, scorer, weight })
  if (kind === 'cp' && seed === 404) all.push({ name: 'suffixCP', scorer, weight, suffix: true })
}
const infer = createPlanner({ parse: readRequest })
const rows = questions([...read('first'), ...read('more')]).map((q) => {
  const { analysis, pool, outcomes } = capture(
    { ...q, minimal: true },
    { parse: readRequest, diverse: true }
  )
  assert(pool.length <= 4)
  const row = { id: q.id, n: pool.length, hit: outcomes.some((o) => o.pass) }
  for (const { name, scorer, weight, suffix } of all) {
    let ranked = order(pool, analysis, scorer, weight)
    if (suffix) ranked = preferKey(q.text, ranked)
    const i = pool.findIndex((p) => p.source === ranked[0]?.source)
    row[name] = {
      rank: i + 1,
      pass: outcomes[i]?.pass ?? false,
      ...(!outcomes[i]?.pass ? { reason: outcomes[i]?.reason ?? 'abstain' } : {}),
    }
    if (name === 'cp404') assert.equal(ranked[0]?.source, infer(q.text)?.source, q.id)
  }
  return row
})
const outside = read('out').map((x) => !!expand(readRequest(x.text ?? x), true).length)
const summary = {}
for (const { name } of all) {
  const score = (summary[name] = {})
  score.pass = rows.filter((r) => r[name].pass).length
  score.wrong = rows.filter((r) => !r[name].pass && r.n > 0).length
  score.abstain = rows.length - score.pass - score.wrong
  score.pairs = rows.filter((r, i) => i % 2 && r[name].pass && rows[i - 1][name].pass).length
  score.changed = rows.filter((r) => r[name].rank !== r.rule.rank).map((r) => r.id)
  score.added = rows.filter((r) => r[name].pass && !r.rule.pass).map((r) => r.id)
  score.lost = rows.filter((r) => !r[name].pass && r.rule.pass).map((r) => r.id)
}
const cp = [summary.cp403, summary.cp404, summary.cp405]
const recall = rows.filter((r) => r.hit).length
const scores = cp.map((r) => r.pairs).sort((a, b) => a - b)
const gates = {
  coverage: recall >= 48,
  median: scores[1] >= 16 && scores[1] - summary.rule.pairs >= 3,
  wins: cp.filter((r) => r.pairs > summary.rule.pairs).length >= 2,
  harms: !cp.some((r) => r.wrong > summary.rule.wrong) && !outside.some(Boolean),
  selected:
    summary.cp404.pairs >= 21 && summary.cp404.pass >= 49 && summary.cp404.pairs === scores[1],
}
console.log(
  JSON.stringify(
    { recall, outside, gates, eligible: Object.values(gates).every(Boolean), summary, rows },
    null,
    2
  )
)
