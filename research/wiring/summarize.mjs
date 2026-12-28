// Latency includes failed attempts. Exposing a program or matching the route
// label is not proof of correctness. Behavioral checks are scored separately.
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { readFileSync, writeFileSync } from 'node:fs'
import { parseArgs } from 'node:util'

const { positionals, values } = parseArgs({
  allowPositionals: true,
  options: { first: { type: 'string' } },
})
if (positionals.length < 1 || positionals.length > 2)
  throw Error('Usage: node summarize.mjs runs.jsonl [goals.json] [--first first.json]')
const [runsFile, goalsFile] = positionals
const [meta, ...runs] = readFileSync(runsFile, 'utf8').trim().split('\n').map(JSON.parse)
const { arms, count } = meta
assert.deepEqual(arms, ['baseline', 'graph', 'wiring'])
assert(Number.isInteger(count) && count > 0)
for (const key of ['css', 'html', 'bytes']) assert.equal(meta[key].length, arms.length)
assert.deepEqual(meta.desktop, { width: 1280, height: 880 })
assert.deepEqual(meta.mobile, { width: 360, height: 820 })
assert.equal(runs.length, count * 6)
assert.equal(new Set(meta.css).size, 1)
let goals
if (goalsFile) {
  const raw = readFileSync(goalsFile)
  assert.equal(meta.goals, createHash('sha256').update(raw).digest('hex'))
  goals = JSON.parse(raw)
  assert.equal(goals.length, count)
}
const trials = arms.map(() => [])
const changedOnRepeat = []
const ids = new Set()
for (let n = 0; n < count; n++) {
  const group = runs.slice(n * 6, n * 6 + 6)
  const id = group[0].id
  assert(!ids.has(id))
  ids.add(id)
  if (goals) assert.equal(id, goals[n].id)
  for (const [j, row] of group.entries()) {
    assert.equal(row.i, n + 1)
    assert.equal(row.j, j)
    assert.equal(row.id, id)
    assert.equal(row.arm, (n + Math.min(j, 5 - j)) % 3)
    assert([row.load, row.ms, row.sync].every((t) => Number.isFinite(t) && t >= 0))
    assert(row.ms >= row.sync)
    for (const key of ['declined', 'wideOverflow', 'overflow'])
      assert.equal(typeof row[key], 'boolean')
    assert(Array.isArray(row.errors))
    if (row.status) assert(row.declined)
    if (row.declined) assert(!row.source && !row.tools && !row.route)
    trials[row.arm].push(row)
    if (j >= 3) {
      const first = group[5 - j]
      const fields = [
        'source',
        'tools',
        'outline',
        'interpretation',
        'screen',
        'message',
        'route',
        'declined',
        'status',
      ].filter((k) => first[k] !== row[k])
      if (fields.length) changedOnRepeat.push({ id, arm: arms[row.arm], fields })
    }
  }
}
const median = (sorted) =>
  (sorted[Math.floor(sorted.length / 2)] + sorted[Math.floor((sorted.length - 1) / 2)]) / 2
const stats = (values) => {
  const sorted = [...values].sort((a, b) => a - b)
  return { median: median(sorted), p95: sorted[Math.ceil(0.95 * values.length) - 1] }
}
function proposal(row) {
  if (row.declined) return null
  // Labels are only a routing hint. Check actual source separately.
  if (/wiring\s+transformer|연결\s*모델/i.test(row.route)) return 'wiring'
  if (/graph\s+transformer|분해\s*모델/i.test(row.route)) return 'graph'
  return null
}
// Optional action-test input. Keep one complete first submission per goal and
// arm, even if its repeated result changed. Never select the better attempt.
if (values.first) {
  const first = runs
    .filter((r) => r.j < 3)
    .map((r) => ({
      ...r,
      name: arms[r.arm],
      proposal: proposal(r),
    }))
  writeFileSync(values.first, JSON.stringify(first, null, 2) + '\n', { flag: 'wx' })
}
const measures = trials.map((rows, i) => {
  const first = rows.filter((r) => r.j < 3)
  return {
    arm: arms[i],
    n: rows.length,
    load: stats(rows.map((r) => r.load)),
    sync: stats(rows.map((r) => r.sync)),
    ms: stats(rows.map((r) => r.ms)),
    declinedFirst: first.filter((r) => r.declined).map((r) => r.id),
    wiringFirst: first.filter((r) => proposal(r) === 'wiring').map((r) => r.id),
    otherFirst: first.filter((r) => !r.declined && !proposal(r)).map((r) => r.id),
    noSourceOrToolsFirst: first
      .filter((r) => !r.declined && !r.source && !r.tools)
      .map((r) => r.id),
    graphFirst: first.filter((r) => proposal(r) === 'graph').map((r) => r.id),
    errors: rows.flatMap((r) => r.errors.map((message) => ({ id: r.id, j: r.j, message }))),
    overflowDesktop: rows.filter((r) => r.wideOverflow).length,
    overflowMobile: rows.filter((r) => r.overflow).length,
  }
})
function difference(from, to) {
  // Within each arm the first and second occurrence of a goal are adjacent.
  const pairs = trials[to].map((row, k) => {
    const other = trials[from][k]
    assert.equal(row.id, other.id)
    assert.equal(row.j < 3, other.j < 3)
    return row.ms - other.ms
  })
  return {
    reference: arms[from],
    compared: arms[to],
    medianMs: measures[to].ms.median - measures[from].ms.median,
    p95Ms: measures[to].ms.p95 - measures[from].ms.p95,
    medianPairedMs: stats(pairs).median,
  }
}
const result = {
  browser: meta.browser,
  goals: count,
  bytes: meta.bytes,
  html: meta.html,
  cssEqual: new Set(meta.css).size === 1,
  cssHash: meta.css[0],
  goalsHash: meta.goals,
  attempts: runs.length,
  screenshots: meta.screenshots,
  measures,
  deltas: [difference(0, 1), difference(0, 2), difference(1, 2)],
  changedOnRepeat,
}
console.log(
  JSON.stringify(result, (_k, v) => (typeof v === 'number' ? Number(v.toFixed(3)) : v), 2)
)
