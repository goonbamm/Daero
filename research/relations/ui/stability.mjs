// Descriptive post-hoc stress test. Report every deletion and order group,
// never replace the primary aggregate with a favorable subset.
import { readFileSync } from 'node:fs'
import { gunzipSync } from 'node:zlib'
import assert from 'node:assert/strict'
import { pretty, summarize } from './report.mjs'

function stats(values) {
  const n = values.length
  assert(n && values.every(Number.isFinite))
  const a = values.toSorted((x, y) => x - y)
  return { n, p50: (a[n >> 1] + a[(n - 1) >> 1]) / 2, p95: a[Math.ceil(0.95 * n) - 1] }
}

function analyze(blocks) {
  const control = blocks.map((b) => b.control),
    lab = blocks.map((b) => b.candidate)
  const delta = (key) => {
    const x = stats(control.map((r) => r[key]))
    const y = stats(lab.map((r) => r[key]))
    return { p50: y.p50 - x.p50, p95: y.p95 - x.p95, medianRatio: y.p50 / x.p50 }
  }
  const paired = blocks.map(({ control, candidate }) => candidate.ms - control.ms)
  const time = delta('ms')
  const loading = delta('load')
  return {
    pairs: blocks.length,
    labFirst: lab.filter((r) => r.position === 1).length,
    time,
    loading,
    rawPaired: stats(paired),
    faster: paired.filter((v) => v < 0).length,
    tied: paired.filter((v) => v === 0).length,
    slower: paired.filter((v) => v > 0).length,
    withinBudgets: time.p50 <= 5 && time.p95 <= 10 && loading.medianRatio <= 1.1,
  }
}

export function sensitivity(meta, rows) {
  const reference = summarize(meta, rows)
  assert.equal(meta.count, 16)
  assert.equal(meta.repeats, 2)
  assert.equal(reference.errors.length, 0)
  const groups = Object.groupBy(rows, (r) => r.pair)
  const blocks = Object.values(groups).map((pair) => {
    assert.equal(pair.length, 2)
    const units = Object.fromEntries(pair.map((r) => [r.arm, r]))
    const { control: a, candidate: b } = units
    for (const field of ['id', 'mode', 'width', 'repeat', 'text']) assert.equal(a[field], b[field])
    assert(a.position !== b.position)
    return { ...units, id: a.id, axis: a.id.slice(0, -2), mode: a.mode, repeat: a.repeat }
  })
  const result = {}
  for (const mode of ['submit', 'typing']) {
    const part = blocks.filter((b) => b.mode === mode)
    const axes = [...new Set(part.map((b) => b.axis))]
    assert.equal(axes.length, 8)
    const all = analyze(part)
    const omit = Object.fromEntries(
      axes.map((k) => {
        const rest = part.filter((p) => p.axis !== k)
        assert.equal(rest.length, 84)
        return [k, analyze(rest)]
      })
    )
    const group = (classifier) =>
      Object.fromEntries(
        Object.entries(Object.groupBy(part, classifier)).map(([k, v]) => [k, analyze(v)])
      )
    const byGoal = group((p) => p.id)
    assert(Object.values(byGoal).every((row) => row.pairs === 6 && row.labFirst === 3))
    result[mode] = {
      all,
      omit,
      byGoal,
      byLead: group((p) => (p.control.position === 1 ? 'control' : 'candidate')),
      byRepeat: group((p) => p.repeat),
    }
  }
  return result
}

if (import.meta.main) {
  const bytes = readFileSync(process.argv[2])
  const [meta, ...rows] = gunzipSync(bytes).toString('utf8').trimEnd().split('\n').map(JSON.parse)
  process.stdout.write(pretty(sensitivity(meta, rows)))
}
