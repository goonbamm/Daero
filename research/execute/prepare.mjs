import { readFileSync, writeFileSync } from 'node:fs'
import assert from 'node:assert/strict'
import { axes, labels, render } from './compile.mjs'
import { core, grades } from './traces.mjs'
import { signals, routes, buckets, cols } from './signals.mjs'
const dir = process.argv[2]
const load = (key) =>
  readFileSync(dir + '/' + key + '.jsonl', 'utf8')
    .trim()
    .split('\n')
    .map(JSON.parse)
const save = (k, v) => writeFileSync(dir + '/' + k, JSON.stringify(v) + '\n')
const lines = (k, v) =>
  writeFileSync(dir + '/' + k + '.jsonl', v.map((r) => JSON.stringify(r)).join('\n') + '\n')
const seen = new Map(),
  graphs = new Set(),
  collision = new Set()
const cached = new Map()
function program(y, limit) {
  const key = JSON.stringify([y, limit])
  if (!cached.has(key)) {
    const p = render(y, limit)
    cached.set(key, { source: p.source, ...core(p.packet) })
  }
  return cached.get(key)
}
function verify(rows, kind) {
  const ids = new Set(),
    pairs = new Map(),
    classes = new Set()
  for (const r of rows) {
    assert(!ids.has(r.id))
    ids.add(r.id)
    if (!pairs.has(r.pair)) pairs.set(r.pair, [])
    pairs.get(r.pair).push(r)
    const y = labels(r)
    for (const [k, values] of Object.entries(axes)) assert(values.includes(y[k]), r.id + ' ' + k)
    const p = program(y, r.plan.limit)
    const grade = grades(p.source, r)
    assert(grade.hit, JSON.stringify([r.id, r.plan, grade]))
    const normalized = r.text.normalize().replace(/[^\p{L}\p{N}]/gu, '')
    if (kind === 'train') {
      graphs.add(p.core)
      seen.set(normalized, r.id)
    } else if (seen.has(normalized) || graphs.has(p.core)) collision.add(r.pair)
    classes.add(p.core)
  }
  for (const [key, pair] of pairs) {
    assert.equal(pair.length, 2, key)
    assert.notEqual(pair[0].text, pair[1].text)
    assert.notDeepEqual(pair[0].expected, pair[1].expected, key)
  }
  return { n: rows.length, pairs: pairs.size, cores: classes.size }
}
// Each intervention changes one decision and repairs its required references.
// No failure signal is taken from the development rows.
function alternate(y, k, v) {
  const z = { ...y, [k]: v }
  if (z.key === '0') {
    z.group = '0'
    z.write = 'append'
    if (['raw', 'distinct'].includes(z.reduce)) z.reduce = 'count'
  }
  if (z.group === '1') z.key = '1'
  if (z.flag === '0' && ['yes', 'no'].includes(z.filter)) z.filter = 'none'
  if (z.numbers !== '2') z.map = 'x'
  if (z.numbers === '0') {
    if (!['raw', 'distinct', 'count'].includes(z.reduce)) z.reduce = 'count'
    if (['ge', 'gt', 'lt', 'le'].includes(z.filter)) z.filter = 'none'
  }
  if (z.key === '0' && z.flag === '0' && z.numbers === '0') return null
  if (z[k] === y[k]) return null
  return z
}
function interventions(y, i) {
  const edits = []
  if (y.key === '1') {
    edits.push(['write', y.write === 'append' ? 'upsert' : 'append'], ['key', '0'])
    if (!['raw', 'distinct'].includes(y.reduce)) edits.push(['group', y.group === '1' ? '0' : '1'])
  }
  if (y.numbers !== '0') edits.push(['numbers', y.numbers === '2' ? '1' : '0'])
  if (y.flag === '1') edits.push(['flag', '0'])
  const other = { gt: 'ge', ge: 'gt', le: 'lt', lt: 'le', yes: 'no', no: 'yes' }
  if (other[y.filter]) edits.push(['filter', other[y.filter]], ['filter', 'none'])
  if (y.numbers === '2') {
    for (const op of ['x', 'sub', 'add', 'mul', 'div', 'positiveDiff'])
      if (op !== y.map) edits.push(['map', op])
  }
  if (y.numbers !== '0' && !['raw', 'distinct'].includes(y.reduce)) {
    const opts = ['sum', 'count', 'mean', 'high', 'low'].filter((k) => k !== y.reduce)
    edits.push(['reduce', opts[i % opts.length]], ['reduce', opts[(i + 1) % opts.length]])
  } else if (y.key === '1') edits.push(['reduce', y.reduce === 'count' ? 'distinct' : 'count'])
  return edits
}
const train = load('train'),
  dev = load('dev')
const summary = {
  train: verify(train, 'train'),
  dev: verify(dev, 'dev'),
  excludedPairs: [...collision].sort(),
}
const clean = dev.filter((r) => !collision.has(r.pair))
assert(clean.length > 0)
summary.devKept = clean.length
lines('heldout', clean)
save('cores.json', [...graphs].sort())
save('meta.json', { axes, routes, buckets, cols })
console.log(summary)
if (!process.argv.includes('--check')) {
  const evidence = [],
    learning = []
  let total = 0,
    wrong = 0
  const counts = {}
  for (const [i, r] of train.entries()) {
    const y = labels(r)
    const bad = []
    for (const [k, v] of interventions(y, i)) {
      const z = alternate(y, k, v)
      if (!z) continue
      const { source } = program(z, r.plan.limit)
      const g = grades(source, r)
      total++
      if (!g.hit) {
        const weight =
          g.reason === 'input' || g.reason === 'display' || g.reason === 'missing-input'
            ? 1
            : 1 - (g.best ?? 0) / (r.rows.length + 2)
        bad.push([k, v, weight])
        counts[k] = (counts[k] || 0) + 1
        wrong++
      }
      evidence.push({
        id: r.id,
        axis: k,
        value: v,
        reason: g.reason,
        firstMismatch: g.example?.step ?? null,
      })
    }
    const { grams, cues } = signals(r.text)
    learning.push({ id: r.id, y, grams, cues, bad })
  }
  summary.interventions = { total, wrong, counts }
  lines('counterfactual', evidence)
  lines('learning', learning)
  save('split.json', summary)
  console.log(summary.interventions)
}
