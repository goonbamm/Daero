import { readFileSync, existsSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { gunzipSync, gzipSync } from 'node:zlib'
import assert from 'node:assert/strict'
import { grade } from './grade.mjs'

const dir = process.argv[2] ?? join(import.meta.dirname, 'results')
const jsonl = (data) =>
  data
    .toString('utf8')
    .trim()
    .split('\n')
    .map((s) => JSON.parse(s))
const file = join(dir, 'runs.jsonl')
const raw = existsSync(file) ? readFileSync(file) : gunzipSync(readFileSync(file + '.gz'))
const records = jsonl(raw)
const cases = new Map(
  ['goals', 'blind']
    .flatMap((x) => jsonl(readFileSync(new URL(x + '.jsonl', import.meta.url))))
    .filter((x) => ['familiar', 'novel', 'blind', 'outside'].includes(x.split))
    .map((x) => [x.id, x])
)
assert.equal(cases.size, 84)
assert.equal(records.length, 84)
assert.equal(new Set(records.map((x) => x.id)).size, 84)
const round = (x) => Math.round(x * 1000) / 1000
const routes = [
  'direct',
  'text',
  'public',
  'matched',
  'clean-text',
  'clean-public',
  'clean-matched',
]
const rows = []
for (const { id, duration, stop, runs } of records) {
  const { split, target } = cases.get(id)
  assert.equal(stop, Math.ceil(duration / 80) * 80)
  assert.deepEqual(new Set(runs.map((r) => r.mode)), new Set(routes))
  const cache = new Map()
  function checked(e) {
    if (!cache.has(e.source)) cache.set(e.source, grade(e.source, target))
    return cache.get(e.source)
  }
  for (const { events, ...run } of runs) {
    const last = events.at(-1)
    const result = checked(last)
    const info = {
      id,
      split,
      duration,
      ...run,
      ...result,
      program: !!last.source,
      other: !!last.other,
    }
    if (run.mode.startsWith('clean-')) {
      rows.push(info)
      continue
    }
    assert(last.final && last.audioMs === stop && last.ready >= stop)
    const partials = events.slice(0, -1)
    assert(
      partials.every((e, i) => !e.final && e.ready >= e.audioMs && e.audioMs === 480 + i * 320)
    )
    if (run.mode === 'direct')
      assert(run.decode === 0 && events.every((x) => x.transcript === null))
    // A transiently correct app does not count if it disappears or becomes wrong.
    const stable =
      result.pass && target ? events[events.findLastIndex((e) => !checked(e).pass) + 1].ready : null
    const wrong = partials.some((e) => e.source && !checked(e).pass)
    const lead = stable === null ? null : round(duration - stable)
    rows.push({
      ...info,
      wrong,
      lead,
      early: lead > 0,
      stopMs: round(last.ready - stop),
      endMs: round(last.ready - duration),
      by250: !!target && result.pass && last.ready <= duration + 250,
    })
  }
}

function pct(xs, p) {
  if (!xs.length) return null
  return [...xs].sort((a, b) => a - b)[Math.ceil((xs.length * p) / 100) - 1]
}
function metrics(arr) {
  const n = arr.length
  const count = (k) => arr.filter((x) => x[k]).length
  const sum = (k) => arr.reduce((s, x) => s + x[k], 0)
  const dist = (k) =>
    [50, 95].map((p) =>
      pct(
        arr.map((x) => x[k]),
        p
      )
    )
  const base = {
    n,
    pass: count('pass'),
    program: count('program'),
    other: count('other'),
    work: dist('work'),
  }
  if (arr[0].mode.startsWith('clean-')) return base
  return {
    ...base,
    wrongDraft: count('wrong'),
    early: count('early'),
    by250: count('by250'),
    leadEarlyMedian: pct(
      arr.filter((x) => x.early).map((x) => x.lead),
      50
    ),
    rtf: Math.round((1e5 * sum('work')) / sum('duration')) / 1e5,
    stopMs: dist('stopMs'),
    endMs: dist('endMs'),
    maxLag: dist('maxLag'),
    meanMs: Object.fromEntries(
      ['encoder', 'decode', 'head', 'planner', 'work'].map((k) => [k, round(sum(k) / n)])
    ),
  }
}

const summary = {}
for (const split of ['blind', 'novel', 'familiar', 'outside', 'positive', 'all']) {
  const subset = rows.filter(
    (r) => split === 'all' || (split === 'positive' ? r.split !== 'outside' : split === r.split)
  )
  summary[split] = Object.fromEntries(
    routes.map((m) => [m, metrics(subset.filter((x) => x.mode === m))])
  )
}
const paired = {}
for (const mode of routes.slice(1, 4)) {
  const byId = new Map(rows.filter((r) => r.mode === mode).map((r) => [r.id, r]))
  const pairs = rows
    .filter((r) => r.split === 'blind' && r.mode === 'direct')
    .map((r) => [r, byId.get(r.id)])
  const wins = pairs.filter(([a, b]) => a.pass && !b.pass).length
  const losses = pairs.filter(([a, b]) => b.pass && !a.pass).length
  const n = wins + losses
  let c = 1,
    sum = 1
  for (let i = 1; i <= Math.min(wins, losses); i++) {
    c *= (n + 1 - i) / i
    sum += c
  }
  paired[mode] = {
    wins,
    losses,
    ties: pairs.length - n,
    exactTwoSided: Math.min(1, (2 * sum) / 2 ** n),
    medianWorkSavedMs: pct(
      pairs.map(([a, b]) => round(b.work - a.work)),
      50
    ),
  }
}
if (existsSync(file)) writeFileSync(file + '.gz', gzipSync(raw, { level: 9 }))
writeFileSync(join(dir, 'summary.json'), JSON.stringify({ summary, paired }, null, 2) + '\n')
writeFileSync(join(dir, 'cases.jsonl'), rows.map((x) => JSON.stringify(x)).join('\n') + '\n')
console.table(
  Object.fromEntries(
    routes.map((m) => [
      m,
      Object.fromEntries(
        ['blind', 'novel', 'familiar', 'outside'].map((s) => [s, summary[s][m].pass])
      ),
    ])
  )
)
