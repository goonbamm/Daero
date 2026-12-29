// Reconstruct retrospective counterfactuals without running a predictor.
import { readFileSync } from 'node:fs'
import assert from 'node:assert/strict'
import { gunzipSync } from 'node:zlib'
import { digest } from '../factors/load.mjs'
import { assemble } from '../factors/reader.js'
import { score } from '../projection/judge.mjs'
import { dates, keys } from './probes.mjs'

const read = (path) => readFileSync(new URL(path, import.meta.url))
const json = (path) => JSON.parse(read(path))
const rows = (path) => read(path).toString().trim().split('\n').map(JSON.parse)
const sum = (xs) => xs.reduce((a, b) => a + b, 0)
const median = (xs) => {
  const s = [...xs].sort((a, b) => a - b)
  return (s[Math.floor((s.length - 1) / 2)] + s[Math.floor(s.length / 2)]) / 2
}
const p95 = (xs) => [...xs].sort((a, b) => a - b)[Math.ceil(0.95 * xs.length) - 1]
const round = (x, n = 2) => Number(x.toFixed(n))

function archives() {
  const first = rows('../local/results/first.jsonl')
  assert.equal(
    digest(read('../local/results/first.jsonl')),
    json('../local/results/summary.json').sha256
  )
  const goals = json('../local/goals.json')
  const supported = goals.filter((x) => !x.external)
  const sets = {},
    errorTypes = {},
    fixed = []
  let wrong = 0,
    declined = 0
  for (const g of supported) {
    const trials = first.filter((x) => x.id === g.id)
    assert.deepEqual(trials.map((x) => x.arm).sort(), [...first[0].arms].sort())
    for (const r of trials) {
      assert.deepEqual(score(g, r.prediction), r.score)
      const accepted = (sets[r.arm] ??= new Set())
      if (r.score.verdict === 'pass') accepted.add(g.id)
      if (r.arm !== 'aligned') continue
      if (!r.prediction) {
        declined++
        continue
      }
      const n = r.prediction.nodes
      const facts = {
        unit: n[0].unit,
        scope: n[10].scope,
        metrics: [n[10], n[12]].filter((x) => x.op !== 'none').map((x) => x.op),
        condition: n[8].op === 'none' ? null : n[8].op,
        threshold: n[5].value ?? null,
        literal: n[5].at,
        confidence: r.prediction.confidence,
      }
      assert.equal(assemble(facts).source, r.prediction.source)
      if (r.score.verdict === 'pass') continue
      wrong++
      const errors = ['unit', 'metrics', 'scope', 'condition', 'threshold'].filter((key) => {
        if (key === 'metrics') return [...g.metrics].sort().join() !== facts.metrics.sort().join()
        return g[key] !== facts[key]
      })
      assert(errors.length)
      const name = errors.join('+')
      ;(errorTypes[name] ??= []).push(g.id)
      const revised = assemble({ ...facts, metrics: g.metrics })
      if (score(g, revised).verdict === 'pass') fixed.push(g.id)
    }
  }
  assert.equal(supported.length, 64)
  assert.equal(sets.aligned.size + wrong + declined, 64)
  assert.deepEqual(fixed, errorTypes.metrics)
  const union = (arms) => new Set(arms.flatMap((arm) => [...sets[arm]])).size
  console.log('Fixed archived decisions, no inference', {
    correct: sets.aligned.size,
    wrong,
    declined,
    errorTypes,
    perfectMetricOnEmitted: sets.aligned.size + fixed.length,
    perfectChoiceOfFlowAndRecords: union(['published', 'aligned']),
    perfectChoiceOfAllFour: union(first[0].arms),
  })
}
function calculators() {
  const trials = rows('../../results/comparison/six/qwen.jsonl').filter((x) => x.event === 'trial')
  assert.equal(trials.length, 240)
  assert(trials.every((t) => t.firstMs > 0 && t.doneMs >= t.firstMs))
  console.table(
    ['genlet', 'openui', 'jsonRender', 'a2ui', 'outline'].map((arm) => {
      const group = trials.filter((t) => t.arm === arm)
      assert.equal(new Set(group.map((x) => x.id)).size, 48)
      return {
        arm,
        earliestMs: Math.min(...group.map((t) => t.firstMs)),
        medianFirstMs: round(median(group.map((t) => t.firstMs)), 3),
        medianDoneMs: round(median(group.map((t) => t.doneMs)), 3),
        underOneSecond: group.filter((t) => t.firstMs <= 1000).length,
        totalMin: round(sum(group.map((t) => t.doneMs)) / 60000),
      }
    })
  )
  console.log('All generation minutes', round(sum(trials.map((t) => t.doneMs)) / 60000))
  const estimate = sum(
    json('../gpu/pilot.json').conditions.map(
      (t) => (t.train_seconds * 4688) / t.steps + t.elapsed_seconds
    )
  )
  console.log('Old four-arm GPU extrapolation only (s)', round(estimate, 1))
}
function graphSize() {
  const ops = (x) => (Array.isArray(x) ? 1 + sum(x.slice(1).map(ops)) : 0)
  const count = ([kind, label, value, action]) => {
    if (kind === 'table') return ops(action)
    if (kind === 'list' || kind === 'button')
      return ops(value) + sum((action ?? []).map(([, rhs]) => ops(rhs)))
    return ops(value)
  }
  const table = Object.entries({ ...dates, ...keys }).map(([id, g]) => ({
    id,
    statements: g.nodes.length,
    expressionOperations: sum(g.nodes.map(count)),
  }))
  console.table(table)
  console.log('Median expression operation count', median(table.map((t) => t.expressionOperations)))
}
function timing() {
  const runs = ['timings', 'timings-2', 'timings-3'].map((name) =>
    JSON.parse(gunzipSync(read(name + '.json.gz')))
  )
  const { diagnostics: d } = runs[0]
  for (const [file, hash] of Object.entries(d.hashes)) assert.equal(digest(read(file)), hash)
  for (const r of runs) {
    assert.deepEqual(r.diagnostics, d)
    for (const k of ['node', 'arch', 'os', 'cpu', 'gzipBytes'])
      assert.equal(r.env[k], runs[0].env[k])
  }
  assert.equal(new Set(runs.map((r) => r.env.started)).size, 3)
  console.log('Byte counts and packing time ms', {
    raw: d.indexBytes,
    cursor: d.cursorArrayBytes,
    gzip: runs[0].env.gzipBytes,
    oldGzip: d.oldGzipBytes,
    pack: runs.map((r) => round(r.env.buildMs)),
    reuse: round((100 * d.unchangedCenters) / d.characters),
  })
  const table = []
  const arms = ['original', 'shared', 'incremental']
  for (const task of ['scores', 'planner', 'submitted']) {
    const count = d.counts[task === 'submitted' ? 'submitted' : 'trace']
    for (const method of arms) {
      const summaries = runs.map((r) => {
        const logs = r.timings[task]
        assert.equal(logs.map((x) => arms.indexOf(x.method)).join(''), '012120201210021102')
        const entries = logs.filter((x) => x.method === method)
        for (const v of entries) {
          assert.equal(v.emitted, task === 'scores' ? count.n : count.emitted)
          assert.equal(v.ns.length, count.n)
          assert(v.ns.every((x) => Number.isSafeInteger(x) && x > 0))
        }
        const micros = Array.from(
          { length: count.n },
          (_, i) => median(entries.map((x) => x.ns[i])) / 1000
        )
        return {
          typical: median(micros),
          tail: p95(micros),
          pooled: p95(entries.flatMap((x) => x.ns)) / 1000,
          sumMs: median(entries.map((x) => sum(x.ns))) / 1e6,
        }
      })
      const center = (k) => round(median(summaries.map((x) => x[k])))
      table.push({
        task,
        method,
        us50: center('typical'),
        us95: center('tail'),
        pooled95: center('pooled'),
        msPerPass: center('sumMs'),
      })
    }
  }
  console.table(table)
}
archives()
calculators()
graphSize()
timing()
