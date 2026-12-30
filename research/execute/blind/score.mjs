import { createHash } from 'node:crypto'
import { readFileSync, writeFileSync } from 'node:fs'
import assert from 'node:assert/strict'
import { grades, core } from '../traces.mjs'
import { createSelected } from '../selected.mjs'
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
  return grades(specs[0].source, { fields, output, rows, expected })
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
      winsVsRules: count((x) => x[k].hit && !x.grammar.hit),
      lossesVsRules: count((x) => !x[k].hit && x.grammar.hit),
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
        { hit: s.hit, questions: s.n, offered: s.offered, p95: s.ms.p95 },
      ])
    )
  )
}

const train = new Set(
  JSON.parse(readFileSync(new URL('../results/cores.json', import.meta.url), 'utf8'))
)
const planner = createSelected(),
  novel = new Map()
for (const { id, text } of records) {
  const row = results.find((r) => r.id === id)
  const { path, packet, specs, y } = planner.inspect(text)
  assert.deepEqual(specs || [], answers[id].selected)
  row.path = path
  if (!packet) continue
  const result = core(packet)
  row.plan = y
  row.structure = { ...result, trained: train.has(result.core) }
  const target = row.selected.reading
  const valueProjection =
    target && (target.columns === null || target.columns.includes(y.group === '1' ? 1 : 0))
  const ops = packet.rows.filter((r) => r[0]).length
  if (
    valueProjection &&
    row.selected.hit &&
    !row.grammar.hit &&
    !result.ambiguous &&
    !row.structure.trained &&
    (y.reduce !== 'raw' || y.filter !== 'none') &&
    ops > 2
  ) {
    if (!novel.has(result.core)) novel.set(result.core, id)
  }
}
summary.novelRecords = Object.fromEntries(novel)
console.log('distinct new core wins', novel.size, [...novel.values()])
dump('grades.jsonl', results.map((x) => JSON.stringify(x)).join('\n') + '\n')
dump('summary.json', JSON.stringify(summary, null, 2) + '\n')
