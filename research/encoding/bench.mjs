import { readFileSync, writeFileSync } from 'node:fs'
import assert from 'node:assert/strict'
import os from 'node:os'
import { build } from '../compact/compiler.mjs'
import { verify } from '../compact/verify.mjs'
import { parse, graph, instantiate } from './ir.mjs'
import { encode, decode } from './binary.mjs'
import { vocabulary, pack, unpack } from './codec.mjs'
const read = (x) => JSON.parse(readFileSync(x + '.json'))
const cases = ['a', 'b', 'c', 'd'].flatMap((x) => read('../compact/' + x))
const corpus = read('corpus'),
  streams = read('streams')
const books = Object.fromEntries(Object.entries(read('books')).map(([k, v]) => [k, vocabulary(v)]))
const text = new TextDecoder('utf-8', { fatal: true, ignoreBOM: true })
const keys = ['dsl', 'prefix', 'dag']
const runs = [],
  rows = [],
  timings = []
let steps = 0,
  checks = 0
for (const [i, item] of corpus.entries()) {
  const { id, src, qwen, nodes, edges, depth } = item
  const c = cases[i]
  assert.equal(c.id, id)
  assert.equal(c.src, src)
  checks += verify(c)
  steps += c.steps.length
  const base = build(src).machine
  const row = { id, qwen, nodes, edges, depth }
  const plans = { original: () => build(src).machine }
  for (const key of keys) {
    const entry = streams[id][key]
    assert.equal(entry.book, key + (i % 5))
    const book = books[entry.book]
    const bytes = Uint8Array.from(Buffer.from(item.bytes[key], 'base64'))
    assert.deepEqual(book.tokenize(bytes), entry.ids)
    const packed = pack(entry.ids)
    assert.deepEqual(book.detokenize(unpack(packed)), bytes)
    if (key === 'dsl') assert.equal(text.decode(bytes), src)
    else assert.deepEqual(decode(bytes), parse(src))
    plans[key] = () => {
      const input = book.detokenize(unpack(packed))
      return key === 'dsl' ? build(text.decode(input)).machine : instantiate(decode(input))
    }
    row[key] = {
      bytes: bytes.length,
      tokens: entry.ids.length,
      packed: packed.length,
      bits: entry.ids.length * 11,
      probeBits: entry.probeBits,
    }
  }
  const machines = keys.map((k) => plans[k]())
  function compare() {
    for (const m of machines) {
      assert.equal(m.title, base.title)
      assert.equal(m.canUndo, base.canUndo)
      assert.deepEqual(m.view, base.view)
    }
  }
  function action(fn) {
    const r = fn(base)
    for (const m of machines) assert.deepEqual(fn(m), r)
    compare()
  }
  compare()
  for (const step of c.steps) {
    if (Array.isArray(step)) action((m) => m.press(...step))
    else if (typeof step === 'string') {
      if (step === '~') action((m) => m.undo())
      else if (step === '*') action((m) => m.reset())
      else action((m) => m.press(step.replace(/^-/, '')))
    } else
      for (const [k, v] of Object.entries(step)) {
        if (k.startsWith('@')) action((m) => m.read(k.slice(1)))
        else if (!'=!?'.includes(k[0])) action((m) => m.set(k, v))
      }
  }
  rows.push(row)
  runs.push(plans)
}
// Keep parsing, decoding and first-view creation inside the timer. No browser cache.
const methods = ['original', ...keys]
for (let trial = -2; trial < 12; trial++) {
  for (let i = 0; i < runs.length; i++) {
    const j = (37 * i + (trial + 2) * 11) % runs.length
    for (let k = 0; k < methods.length; k++) {
      const key = methods[(k + i + trial + 4) % 4]
      const t = performance.now()
      const m = runs[j][key]()
      const ms = performance.now() - t
      assert.ok(m.view.length)
      if (trial >= 0) timings.push({ id: j + 1, trial, key, ms })
    }
  }
}
function summary(a) {
  a.sort((a, b) => a - b)
  const total = a.reduce((s, x) => s + x, 0)
  return {
    median: (a[Math.floor((a.length - 1) / 2)] + a[Math.floor(a.length / 2)]) / 2,
    p95: a[Math.ceil(a.length * 0.95) - 1],
    max: a.at(-1),
    total,
  }
}
const results = { apps: rows.length, steps, checks, cpu: os.cpus()[0].model, node: process.version }
for (const key of ['qwen', 'nodes', 'edges', 'depth'])
  results[key] = summary(rows.map((r) => r[key]))
for (const key of methods) {
  const r = (results[key] = { ms: summary(timings.filter((x) => x.key === key).map((x) => x.ms)) })
  if (key !== 'original') {
    for (const metric of Object.keys(rows[0][key]))
      r[metric] = summary(rows.map((x) => x[key][metric]))
    r.under100 = rows.filter((x) => x[key].tokens <= 100).length
    r.under200 = rows.filter((x) => x[key].tokens <= 200).length
  }
  console.log(key, r.ms.median, r.ms.p95, r.tokens?.median, r.under100)
}
for (const [k, x] of Object.entries({ results, rows, timings }))
  writeFileSync(k + '.json', JSON.stringify(x) + '\n')
console.log(results.apps, steps, checks)
