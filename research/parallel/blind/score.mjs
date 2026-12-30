import { createHash } from 'node:crypto'
import { readFileSync, writeFileSync } from 'node:fs'
import assert from 'node:assert/strict'
import { testProgram } from '../../intent-data/grade.mjs'
const sha = (s) => createHash('sha256').update(s).digest('hex')
const dir = process.argv[2]
const read = (k) => readFileSync(dir + '/' + k, 'utf8')
const lines = (k) =>
  read(k + '.jsonl')
    .trim()
    .split('\n')
    .map(JSON.parse)
const dump = (k, body) => writeFileSync(dir + '/' + k, body)
const { input, answers, ms, names, trials } = JSON.parse(read('capture.json'))
assert.equal(input, sha(read('requests.jsonl')))
const open = lines('free'),
  records = lines('records')
assert.deepEqual(
  [...open, ...records].map(({ id, text }) => ({ id, text })),
  lines('requests')
)
const reviews = new Map()
for (const x of lines('reviews')) {
  assert(!reviews.has(x.key) && typeof x.pass === 'boolean' && x.reason.length)
  reviews.set(x.key, x)
}
assert.deepEqual(
  [...reviews.keys()].sort(),
  lines('masked')
    .map((x) => x.key)
    .sort()
)
function recordCheck(specs, { fields, output, rows, expected }) {
  if (specs.length !== 1 || specs[0].type !== 'program') return { hit: false, reason: 'no-program' }
  assert(rows.length >= 4 && rows.length === expected.length)
  const steps = rows.map((row, i) => ({ row, expected: expected[i] }))
  const replay = [...steps, { op: 'undo', expected: expected.at(-2) }, steps.at(-1)]
  const scene = { fields, outputs: [output] }
  return testProgram(specs[0].source, scene, { side: 0, runs: [replay] })
}
function grade(item, key) {
  const { id } = item,
    specs = answers[id][key]
  if (!specs.length) return { hit: false, offered: false, reason: 'none' }
  if (id[0] === 'R') return { ...recordCheck(specs, item), offered: true }
  const hash = sha(id + JSON.stringify(specs)).slice(0, 16)
  const review = reviews.get(hash)
  assert(review)
  return { hit: review.pass, offered: true, key: hash, reason: review.reason }
}
const results = []
const summary = {}
const timing = (values) => {
  values.sort((a, b) => a - b)
  const pc = (p) => +values[Math.ceil(values.length * p) - 1].toFixed(3)
  return { p50: pc(0.5), p95: pc(0.95), n: values.length }
}
for (const [kind, items] of [
  ['free', open],
  ['records', records],
]) {
  const stats = (summary[kind] = {})
  const rows = items.map((item) => ({
    id: item.id,
    ...Object.fromEntries(names.map((k) => [k, grade(item, k)])),
  }))
  results.push(...rows)
  for (const k of names) {
    const durations = items.flatMap((item) => ms[item.id][k])
    assert.equal(durations.length, items.length * trials)
    const count = (fn) => rows.filter(fn).length
    stats[k] = {
      n: items.length,
      offered: count((x) => x[k].offered),
      hit: count((x) => x[k].hit),
      betterThanResearch: count((x) => x[k].hit && !x.research.hit),
      worseThanResearch: count((x) => !x[k].hit && x.research.hit),
      ms: timing(durations),
      offeredMs: rows.some((r) => r[k].offered)
        ? timing(rows.filter((r) => r[k].offered).flatMap((r) => ms[r.id][k]))
        : null,
    }
  }
  console.table(
    Object.fromEntries(
      Object.entries(stats).map(([k, s]) => [
        k,
        { hit: s.hit, n: s.n, offered: s.offered, ...s.ms },
      ])
    )
  )
}
dump('grades.jsonl', results.map((x) => JSON.stringify(x)).join('\n') + '\n')
dump('summary.json', JSON.stringify(summary, null, 2) + '\n')
