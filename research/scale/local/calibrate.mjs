// Development-only choice of shared thresholds. No sealed prompts or
// predictions enter here. Select independently for metric set and scope.
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { digest } from '../factors/load.mjs'
import { local } from './load.mjs'
import { cutoffs, evidence } from './positions.js'
const raw = readFileSync(process.argv[2])
assert.equal(
  digest(raw),
  JSON.parse(readFileSync(new URL('../cpu/fresh-audit.json', import.meta.url))).corpus.valid.sha256
)
const dev = JSON.parse(readFileSync(new URL('../../flow/reading.json', import.meta.url))).map(
  (g) => ({ ...g, metrics: [g.op] })
)
const allowed = new Set(
  'input none key space rows fixed insert gt ge lt le sum mean min max count'.split(' ')
)
const metrics = new Set(['sum', 'mean', 'min', 'max', 'count'])
const valid = []
for (const line of raw.toString().trim().split('\n')) {
  const { text, graph } = JSON.parse(line)
  const ops = graph.map((n) => n.op)
  if (
    ops[15] !== 'insert' ||
    ops.some((k) => !allowed.has(k)) ||
    ops.filter((k) => k === 'input').length !== 1 ||
    ops.filter((k) => k === 'key').length > 1
  )
    continue
  valid.push({ text, metrics: ops.filter((k) => metrics.has(k)).sort(), scope: graph[10].scope })
}
assert.equal(valid.length, 654)
assert.equal(dev.length, 32)
const data = {}
for (const key of ['pooled', 'aligned']) {
  const m = local(key)
  for (const [name, rows] of Object.entries({ dev, valid }))
    data[key + '-' + name] = rows.map((g) => [g, evidence(m, g.text)])
}
const grid = [
  0.003, 0.005, 0.01, 0.015, 0.02, 0.03, 0.04, 0.05, 0.075, 0.1, 0.125, 0.15, 0.175, 0.2, 0.25, 0.3,
  0.35, 0.4, 0.45, 0.5,
]
const out = { n: Object.fromEntries(Object.entries(data).map(([k, v]) => [k, v.length])), grid }
for (const field of ['metrics', 'scope']) {
  const trials = grid.map((t) => {
    const correct = Object.values(data).map(
      (rows) =>
        rows.filter(([g, es]) => {
          const estimate =
            field === 'metrics'
              ? es
                  .slice(0, -1)
                  .filter((x) => x.probability >= t)
                  .map((x) => x.name)
                  .sort()
              : es.at(-1).probability > t
                ? 'group'
                : 'all'
          return String(estimate) === String(g[field])
        }).length
    )
    const mean = correct.reduce((a, n, i) => a + n / Object.values(out.n)[i], 0) / correct.length
    return { t, correct, mean }
  })
  const best = trials.toSorted((a, b) => b.mean - a.mean)[0].t
  assert.equal(best, cutoffs[field])
  out[field] = { best, trials }
}
console.log(JSON.stringify(out, null, 2))
