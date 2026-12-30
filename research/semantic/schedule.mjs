// Supplementary post-grading comparison. Never replace frozen first timings.
import assert from 'node:assert/strict'
import { cpus } from 'node:os'
import { createSession } from '../../public/session.js'
import { createSemantic } from './planner.mjs'
import { read, lines, save, sha } from './blind/common.mjs'
const methods = ['serial', 'overlap']
const runs = 20
const out = process.argv[2]
assert(out, 'Expected new output JSON path')
const ref = (name) => read(new URL('results/' + name, import.meta.url))
const planners = {}
const results = { cpu: cpus()[0].model, node: process.version, runs }
try {
  for (const name of methods)
    planners[name] = createSemantic('encoder', { overlap: name === 'overlap' })
  for (const set of ['free', 'records']) {
    const { answers, referenceDate } = JSON.parse(ref(set + '/capture.json'))
    process.env.DAERO_REFERENCE_DATE = referenceDate
    const rows = lines(ref(set + '/requests.jsonl'))
    const raw = Object.fromEntries(rows.map(({ id }) => [id, { serial: [], overlap: [] }]))
    for (let r = -1; r < runs; r++) {
      const order = rows.map(({ id, text }, i) => ({ id, text, i, rank: sha([r, id].join('/')) }))
      order.sort((a, b) => (a.rank < b.rank ? -1 : 1))
      for (const { id, text, i } of order) {
        for (const method of (i + r) % 2 ? methods.toReversed() : methods) {
          const planner = planners[method]
          const start = performance.now()
          const result = createSession({ planner })
            .begin({ policy: 'guarded' })
            .commit(text).visible
          const ms = performance.now() - start
          assert.deepEqual(result, answers[id].semantic, method + ' ' + id)
          if (r >= 0) raw[id][method].push(+ms.toFixed(6))
        }
      }
    }
    const stats = (key, offered) => {
      const t = rows
        .flatMap(({ id }) => (offered && !answers[id].semantic.length ? [] : raw[id][key]))
        .sort((a, b) => a - b)
      const pct = (x) => t[Math.ceil(x * t.length) - 1]
      return { n: t.length, p50: pct(0.5), p95: pct(0.95) }
    }
    const summary = Object.fromEntries(
      methods.map((m) => [m, { ms: stats(m, false), offered: stats(m, true) }])
    )
    console.log(set, summary)
    results[set] = { summary, raw }
  }
  save(out, JSON.stringify(results) + '\n')
} finally {
  for (const planner of Object.values(planners)) planner.close()
}
