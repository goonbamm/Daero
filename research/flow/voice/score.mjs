import { readFileSync } from 'node:fs'
import assert from 'node:assert/strict'
const read = (file) => readFileSync(new URL(file, import.meta.url), 'utf8')
const [header, ...rows] = read('paired.jsonl').trim().split('\n').map(JSON.parse)
const candidates = JSON.parse(read('review.json')),
  keys = JSON.parse(read('review.key.json')),
  grades = JSON.parse(read('grades.json'))
assert.equal(rows.length, 64)
assert.equal(candidates.length, rows.filter((x) => x.retained250).length)
assert.equal(candidates.length, keys.length)
assert.equal(candidates.length, grades.length)
for (const candidate of candidates) {
  const { code, id } = candidate
  const key = keys.find((x) => x.code === code && x.id === id)
  const match = grades.filter((x) => x.code === code && x.id === id)
  assert.equal(match.length, 1)
  const row = rows.find((x) => x.id === id && header.arms[x.arm] === key.arm)
  assert(row.retained250 && !row.judgment)
  assert.equal(candidate.initial.source, row.action.source)
  assert.equal(candidate.final.source, row.final.source)
  assert.equal(candidate.target, row.action.target)
  assert.equal(typeof match[0].pass, 'boolean')
  if (match[0].pass) assert(!row.interrupted)
  row.judgment = match[0]
}
const report = {}
for (const [arm, name] of header.arms.entries()) {
  const subset = rows.filter((x) => x.arm === arm)
  const n = (fn) => subset.filter(fn).length
  const median = (k) => {
    const samples = subset
      .map((x) => x[k])
      .filter(Number.isFinite)
      .sort((a, b) => a - b)
    const count = samples.length
    return {
      count,
      ms: count ? Math.round((samples[(count - 1) >> 1] + samples[count >> 1]) * 50) / 100 : null,
    }
  }
  const route = arm ? 'Flow Transformer' : 'Wiring Transformer'
  report[name] = {
    total: subset.length,
    errors: n((r) => r.errors.length),
    appSeen: n((r) => r.first),
    action: n((r) => r.action),
    retained: n((r) => r.retained),
    retained250: n((r) => r.retained250),
    interruptedOfRetained250: n((r) => r.retained250 && r.interrupted),
    correct: n((r) => r.judgment?.pass),
    direct: n(
      (r) => r.judgment?.pass && r.action.route.startsWith(route) && r.final.route.startsWith(route)
    ),
    medians: Object.fromEntries(
      [
        'asrFinalMs',
        'finalMs',
        'firstSurfaceMs',
        'firstPaintMs',
        'firstActionMs',
        'actionConfirmedMs',
        'retentionCheckMs',
      ].map((k) => [k, median(k)])
    ),
    decisions: subset.filter((x) => x.judgment).map((x) => x.judgment),
  }
}
console.log(JSON.stringify(report, null, 2))
