// From the benchmark output directory run node /path/to/bench.mjs.
// Same text for each method, ending at first VM views or a recorded decline/error.
// No DOM, cold model loading, grading, or JSON serialisation in measured latency.
import { readFileSync, writeFileSync } from 'node:fs'
import { cpus } from 'node:os'
import assert from 'node:assert/strict'
import { createIntentPlanner } from '../../public/intent-planner.js'
import { createMachine } from '../../public/program.js'
import { valid } from '../../public/schema.js'
import { createDynamics } from '../dynamics/planner.mjs'
import { predict as copygraph } from '../copygraph/browser.mjs'
import { predict } from './predict.mjs'
import { build } from '../compact/compiler.mjs'

const warmups = 3
const trials = 20
const rows = JSON.parse(readFileSync('requests.json', 'utf8')).map(({ id, text }) => ({ id, text }))
assert(
  rows.length && rows.every((r) => r.id != null && typeof r.text === 'string' && r.text.trim())
)
assert.equal(new Set(rows.map((x) => x.id)).size, rows.length)

const empty = (status) => ({ status, specs: [], views: [] })

function planner(run) {
  return (text) => {
    const specs = run(text, []) ?? []
    if (!specs.length) return empty('declined')
    const programs = specs.filter((s) => s.type === 'program')
    const views = programs.map((s) => createMachine(s.source).view)
    // A built-in widget does not have a VM. Count it separately.
    if (!programs.length && !valid(specs)) throw Error('Invalid widget spec')
    if (views.some((v) => !v.length)) throw Error('Empty VM view')
    return { status: programs.length ? 'program' : 'widget', specs, views }
  }
}

function generator(run) {
  return (text) => {
    const { src = '', graph = [], clauses = [] } = run(text)
    const raw = { src, graph, clauses }
    if (!src.trim()) return { ...empty('declined'), ...raw }
    try {
      const { machine, program } = build(src)
      const view = machine.view
      if (!view.length) throw Error('Empty VM view')
      return {
        status: 'program',
        specs: [{ type: 'program', source: program }],
        views: [view],
        ...raw,
      }
    } catch (e) {
      // Preserve the first prediction for review even if the compiler rejects it.
      return { ...empty('invalid'), error: String(e), ...raw }
    }
  }
}

const methods = {
  public: planner(createIntentPlanner().planner),
  dynamics: planner(createDynamics()),
  copygraph: generator(copygraph),
  clause: generator(predict),
}
const names = Object.keys(methods)
const signatures = rows.map(() => ({}))
for (let round = -warmups; round < trials; round++) {
  // Rotate both request and method order. Each method sees a fresh session.
  for (let j = 0; j < rows.length; j++) {
    const i = (j + round + warmups) % rows.length
    const row = rows[i]
    for (let k = 0; k < names.length; k++) {
      const name = names[(k + i + round + warmups) % names.length]
      const run = methods[name]
      let answer
      const start = performance.now()
      try {
        answer = run(row.text)
      } catch (e) {
        answer = { ...empty('invalid'), error: String(e) }
      }
      const elapsed = performance.now() - start
      const signature = JSON.stringify(answer)
      if (round === -warmups) {
        signatures[i][name] = signature
        row[name] = { ...answer, ms: [] }
      } else {
        assert.equal(signature, signatures[i][name], 'Changed output for ' + row.id + '/' + name)
      }
      if (round >= 0) row[name].ms.push(+elapsed.toFixed(6))
    }
  }
}

function stats(xs) {
  const a = xs.flatMap((x) => x.ms).sort((u, v) => u - v)
  const n = a.length
  if (!n) return { n, median: null, p95: null, max: null }
  return {
    n,
    median: (a[Math.floor((n - 1) / 2)] + a[Math.floor(n / 2)]) / 2,
    p95: a[Math.ceil(0.95 * n) - 1],
    max: a.at(-1),
  }
}

const summary = {}
const ready = (x) => x.status === 'program' || x.status === 'widget'
for (const name of names) {
  const results = rows.map((r) => r[name])
  summary[name] = {
    counts: Object.fromEntries(
      ['program', 'widget', 'declined', 'invalid'].map((s) => [
        s,
        results.filter((x) => x.status === s).length,
      ])
    ),
    all: stats(results),
    ready: stats(results.filter(ready)),
    program: stats(results.filter((x) => x.status === 'program')),
    commonProgram: stats(
      rows.filter((r) => names.every((m) => r[m].status === 'program')).map((r) => r[name])
    ),
  }
}
const data = { cpu: cpus()[0].model, node: process.version, warmups, trials, summary, rows }
const generated = rows.map(({ id, text, clause: { src = '', graph = [], clauses = [] } }) => ({
  id,
  text,
  src,
  graph,
  clauses,
}))
writeFileSync('base.json', JSON.stringify(data, null, 2) + '\n')
writeFileSync('generated.json', JSON.stringify(generated, null, 2) + '\n')
console.log(summary)
