// Run in the directory containing generated.json. No labels or checks are read.
// "public" and "dynamics" start from the request. "compact" starts from the
// model's emitted DSL, so its times exclude text inference and graph lowering.
import { readFileSync, writeFileSync } from 'node:fs'
import { cpus } from 'node:os'
import assert from 'node:assert/strict'
import { createIntentPlanner } from '../../public/intent-planner.js'
import { createMachine } from '../../public/program.js'
import { valid } from '../../public/schema.js'
import { createDynamics } from '../dynamics/planner.mjs'
import { predict } from './browser.mjs'
import { build } from '../compact/compiler.mjs'

const warmups = 3
const trials = 20
const input = JSON.parse(readFileSync('generated.json', 'utf8'))
const rows = input.map(({ id, text }) => ({ id, text }))
assert(
  rows.length && rows.every((r) => r.id != null && typeof r.text === 'string' && r.text.trim())
)
assert.equal(new Set(rows.map((x) => x.id)).size, rows.length)

function runPlanner(planner) {
  return ({ text }) => {
    const specs = planner(text, []) ?? []
    if (!specs.length) return { status: 'declined', specs, views: [] }
    const programs = specs.filter((s) => s.type === 'program')
    const views = programs.map((s) => createMachine(s.source).view)
    // A built-in widget has no VM. Its validated specification is ready for
    // the DOM renderer, but it does not enter the program-only distribution.
    if (!programs.length && !valid(specs)) throw Error('Invalid widget spec')
    if (views.some((v) => !v.length)) throw Error('Empty VM view')
    return { status: programs.length ? 'program' : 'widget', specs, views }
  }
}
const methods = {
  public: runPlanner(createIntentPlanner().planner),
  dynamics: runPlanner(createDynamics()),
  copygraph({ text }) {
    return methods.compact(predict(text))
  },
  compact({ src }) {
    if (!src?.trim()) return { status: 'declined', specs: [], views: [] }
    const { machine, program } = build(src)
    const view = machine.view
    if (!view.length) throw Error('Empty VM view')
    return { status: 'program', specs: [{ type: 'program', source: program }], views: [view] }
  },
}
for (const item of input) {
  assert.deepEqual(predict(item.text), { text: item.text, src: item.src, graph: item.graph })
}
const names = Object.keys(methods)
const signatures = rows.map(() => ({}))
for (let round = -warmups; round < trials; round++) {
  // Rotate both request and method order. Always use a fresh session base.
  for (let j = 0; j < rows.length; j++) {
    const i = (j + round + warmups) % rows.length
    const row = rows[i]
    for (let k = 0; k < names.length; k++) {
      const name = names[(k + i + round + warmups) % names.length]
      const run = methods[name]
      let answer
      const start = performance.now()
      try {
        answer = run(input[i])
      } catch (e) {
        answer = { status: 'invalid', specs: [], views: [], error: String(e) }
      }
      const elapsed = performance.now() - start
      // Serialisation, comparison, and recording are outside the timer.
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
writeFileSync('base.json', JSON.stringify(data, null, 2) + '\n')
console.log(summary)
