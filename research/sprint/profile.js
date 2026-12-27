// Diagnostic only. Measure planning work on identical previously observed
// development prefixes. No audio, DOM, endpoint score or holdout text here.
import { readFileSync, writeFileSync } from 'node:fs'
import { createSession, plan } from '../../public/index.js'
import { checkOpen } from '../goals/open.js'

const path = (name) => new URL('../results/sprint/' + name + '.json', import.meta.url)
const goals = readFileSync(new URL('../goals/everyday.jsonl', import.meta.url), 'utf8')
  .trim()
  .split('\n')
  .map(JSON.parse)
const { logs } = JSON.parse(readFileSync(path('run2'), 'utf8'))
const initial = [{ type: 'tracker', title: '기록', fields: [{ label: '금액', kind: 'number' }] }]
function measure(interim, grade = false) {
  return logs.map(({ id, events }, i) => {
    const turn = createSession({
      initial,
      interimPlanner: (t, b) => plan(t, b, undefined, interim),
    }).begin()
    const costs = []
    let correct = 0,
      first = null,
      reversals = 0,
      previous = false
    for (const [j, [, prefix]] of events.slice(0, -1).entries()) {
      const begin = performance.now()
      const next = turn.preview(prefix)
      costs.push(Math.round(1000 * (performance.now() - begin)))
      if (!grade) continue
      const ok = !!next.design && checkOpen(goals[i], next.design.source)
      if (ok) {
        first ??= j
        correct++
      }
      if (previous && !ok) reversals++
      previous = ok
    }
    return grade ? { id, correct, first, reversals, total: costs.length } : costs
  })
}
const result = { node: process.version, input: 'run2', unit: 'microseconds', warmup: 2, rounds: 6 }
for (const name of ['literal', 'interim']) {
  const interim = name === 'interim'
  result[name] = { graded: measure(interim, true), samples: [] }
}
for (let i = -result.warmup; i < result.rounds; i++) {
  for (const name of i % 2 ? ['interim', 'literal'] : ['literal', 'interim']) {
    const sample = measure(name === 'interim').flat()
    if (i >= 0) result[name].samples.push(sample)
  }
}
for (const name of ['literal', 'interim']) {
  const { graded, samples } = result[name]
  const timings = samples.flat().sort((a, b) => a - b)
  const sum = (values) => values.reduce((a, b) => a + b, 0)
  console.log(name, {
    correctShapes: sum(graded.map((g) => g.correct)),
    prefixes: sum(graded.map((g) => g.total)),
    reversals: sum(graded.map((g) => g.reversals)),
    medianUs: timings[Math.floor(timings.length / 2)],
    p95Us: timings[Math.ceil(timings.length * 0.95) - 1],
    averageUs: Math.round(sum(timings) / timings.length),
  })
}
if (process.argv.includes('--record'))
  writeFileSync(path('profile'), JSON.stringify(result, null, 2) + '\n', { flag: 'wx' })
