// Latency includes failed attempts. Exposing a program or matching the route
// label is not proof of correctness. Behavioral checks are scored separately.
import assert from 'node:assert/strict'
import { createHash, randomInt } from 'node:crypto'
import { readFileSync, writeFileSync } from 'node:fs'
import { parseArgs } from 'node:util'

const { positionals, values } = parseArgs({
  allowPositionals: true,
  options: { first: { type: 'string' }, blind: { type: 'string' } },
})
if (positionals.length < 1 || positionals.length > 2)
  throw Error(
    'Usage: node summarize.mjs runs.jsonl [goals.json] [--first first.json] [--blind review.json]'
  )
const [runsFile, goalsFile] = positionals
const [meta, ...runs] = readFileSync(runsFile, 'utf8').trim().split('\n').map(JSON.parse)
const { arms, count, repeats, group } = meta
assert.deepEqual(arms, ['wiring', 'flow'])
assert(['open', 'targeted'].includes(group))
assert.equal(repeats, group === 'open' ? 4 : 1)
assert(Number.isInteger(count) && count > 0)
for (const key of ['css', 'html', 'bytes']) assert.equal(meta[key].length, arms.length)
assert.equal(meta.html[0], 'ced5cf2d9b766835153bb4da5143e82b061254ef5979a9c0c159abc08224c730')
assert.deepEqual(meta.desktop, { width: 1280, height: 880 })
assert.deepEqual(meta.mobile, { width: 360, height: 820 })
const visits = repeats * arms.length
assert.equal(runs.length, count * visits)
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
  const batch = runs.slice(n * visits, (n + 1) * visits)
  const id = batch[0].id
  assert(!ids.has(String(id)))
  ids.add(String(id))
  if (goals) assert.equal(id, goals[n].id)
  for (const [j, row] of batch.entries()) {
    assert.equal(row.i, n + 1)
    assert.equal(row.j, j)
    assert.equal(row.id, id)
    assert.equal(row.arm, (n + [0, 1, 1, 0][j % 4]) % 2)
    assert([row.load, row.ms, row.sync].every((t) => Number.isFinite(t) && t >= 0))
    assert(row.load > 0 && row.ms >= row.sync)
    for (const key of ['declined', 'wideOverflow', 'overflow'])
      assert.equal(typeof row[key], 'boolean')
    assert(Array.isArray(row.errors))
    for (const key of ['screen', 'message', 'route', 'status', 'interpretation'])
      assert.equal(typeof row[key], 'string')
    for (const key of ['source', 'tools', 'outline'])
      assert(row[key] === null || typeof row[key] === 'string')
    if (row.status) assert(row.declined)
    if (row.declined) assert(!row.source && !row.tools && !row.route && !row.outline)
    trials[row.arm].push(row)
    if (j >= 2) {
      const first = batch.find((r) => r.arm === row.arm)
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
      if (fields.length) changedOnRepeat.push({ id, arm: arms[row.arm], j, fields })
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
  if (row.route === 'Wiring Transformer · 결과 확인') return 'wiring'
  if (row.route === 'Flow Transformer · 결과 확인') return 'flow'
  return null
}
// Optional action-test input. Keep one complete first submission per goal and
// arm, even if its repeated result changed. Never select the better attempt.
const save = (file, records) =>
  writeFileSync(file, JSON.stringify(records, null, 2) + '\n', { flag: 'wx' })
const first = runs
  .filter((r) => r.j < 2)
  .map((r) => ({ ...r, name: arms[r.arm], proposal: proposal(r) }))
if (values.first) save(values.first, first)
if (values.blind) {
  // Only give reviewers the review file. Keep the randomized key separate
  // until judgments on both outputs for each goal have been recorded.
  const review = [],
    key = []
  for (let i = 0; i < first.length; i += 2) {
    const pair = first.slice(i, i + 2)
    if (randomInt(2)) pair.reverse()
    for (const [k, row] of pair.entries()) {
      const { id, screen, message, status, declined, source, tools } = row
      const sample = k ? 'B' : 'A'
      review.push({ id, sample, screen, message, status, declined, source, tools })
      key.push({ id, sample, name: row.name })
    }
  }
  save(values.blind + '.key.json', key)
  save(values.blind, review)
}
const measures = trials.map((rows, i) => {
  const first = rows.filter((r) => r.j < 2)
  assert.equal(first.length, count)
  return {
    arm: arms[i],
    n: rows.length,
    load: stats(rows.map((r) => r.load)),
    sync: stats(rows.map((r) => r.sync)),
    ms: stats(rows.map((r) => r.ms)),
    declinedFirst: first.filter((r) => r.declined).map((r) => r.id),
    wiringFirst: first.filter((r) => proposal(r) === 'wiring').map((r) => r.id),
    flowFirst: first.filter((r) => proposal(r) === 'flow').map((r) => r.id),
    otherFirst: first.filter((r) => !r.declined && !proposal(r)).map((r) => r.id),
    noSourceOrToolsFirst: first
      .filter((r) => !r.declined && !r.source && !r.tools)
      .map((r) => r.id),
    errors: rows.flatMap((r) => r.errors.map((message) => ({ id: r.id, j: r.j, message }))),
    overflowDesktop: rows.filter((r) => r.wideOverflow).length,
    overflowMobile: rows.filter((r) => r.overflow).length,
  }
})
function difference(from, to) {
  // Pair by goal and occurrence, even when the leading arm changes.
  const pairs = trials[to].map((row, k) => {
    const other = trials[from][k]
    assert.equal(row.id, other.id)
    assert.equal(Math.floor(row.j / 2), Math.floor(other.j / 2))
    return row.ms - other.ms
  })
  return {
    reference: arms[from],
    compared: arms[to],
    medianMs: measures[to].ms.median - measures[from].ms.median,
    p95Ms: measures[to].ms.p95 - measures[from].ms.p95,
    medianPairedMs: stats(pairs).median,
    medianLoadPct:
      (100 * (measures[to].load.median - measures[from].load.median)) / measures[from].load.median,
  }
}
const delta = difference(0, 1)
const result = {
  browser: meta.browser,
  group,
  repeats,
  goals: count,
  bytes: meta.bytes,
  html: meta.html,
  cssEqual: new Set(meta.css).size === 1,
  cssHash: meta.css[0],
  goalsHash: meta.goals,
  attempts: runs.length,
  screenshots: meta.screenshots,
  measures,
  deltas: [delta],
  openTimingPassed:
    group === 'open' && count === 32 && meta.html[0] !== meta.html[1]
      ? delta.medianMs <= 5 && delta.p95Ms <= 10 && delta.medianLoadPct <= 10
      : null,
  changedOnRepeat,
}
console.log(
  JSON.stringify(result, (_k, v) => (typeof v === 'number' ? Number(v.toFixed(3)) : v), 2)
)
