// Standalone planner time only. Counterbalance the order of all four
// implementations. No screen, input automation, ASR, worker or network.
import assert from 'node:assert/strict'
import { cpus } from 'node:os'
import { createPlanner } from '../planner.js'
import { questions, read } from './evaluate.mjs'
const texts = questions([...read('first'), ...read('more')]).map((q) => q.text)
const streams = texts.slice(0, 16).flatMap((t) => Array.from(t, (_, i) => t.slice(0, i + 1)))
const fast = process.argv.includes('--defer')
const names = fast
  ? ['ruleAll', 'cpAll', 'ruleOne', 'cpOne']
  : ['rule', 'cpFull', 'cpPrefix', 'cpCached']
const options = fast
  ? [{ learned: false, defer: false }, { defer: false }, { learned: false }, {}]
  : [{ learned: false }, { cache: false, reuse: false }, { cache: false }, {}].map((o) => ({
      ...o,
      defer: false,
    }))
const planners = options.map(createPlanner)
const results = {}
const orders = ['0123', '1302', '2031', '3210']
function stats(samples) {
  const n = samples.length
  const a = samples.toSorted((x, y) => x - y)
  const p50 = (a[Math.floor(n / 2)] + a[Math.floor((n - 1) / 2)]) / 2
  const p95 = a[Math.ceil(n * 0.95) - 1]
  const mean = a.reduce((p, s) => p + s, 0) / n
  return { n, p50, p95, mean }
}
for (const [name, input] of [
  ['full', texts],
  ['prefix', streams],
]) {
  const arms = names.map(() => [])
  const summaries = []
  const check = []
  for (let i = 0; i < 4; i++) {
    const planner = planners[i]
    for (const text of input.slice(0, 64)) planner(text)
  }
  for (const sequence of orders) {
    const log = {}
    const y = Array.from(sequence, Number)
    for (const j of y) {
      const trials = []
      const planner = planners[j]
      let emitted = 0
      for (const t of input) {
        const start = performance.now()
        const p = planner(t)
        const end = performance.now()
        trials.push(end - start)
        arms[j].push(end - start)
        emitted += Number(p != null)
      }
      if (j === 1 || j === 2 || j === 3) check.push(emitted)
      log[names[j]] = { ...stats(trials), emitted }
    }
    summaries.push(log)
  }
  assert.equal(new Set(check).size, 1)
  results[name] = {
    summaries,
    cumulative: Object.fromEntries(arms.map((a, j) => [names[j], stats(a)])),
  }
}
console.log(
  JSON.stringify(
    { runtime: process.version, cpu: cpus()[0].model, unit: 'ms', orders, results },
    null,
    2
  )
)
