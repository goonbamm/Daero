import assert from 'node:assert/strict'
import { readFileSync, writeFileSync } from 'node:fs'
import os from 'node:os'
import { instantiate } from '../encoding/ir.mjs'
import { decode } from '../encoding/binary.mjs'
import { vocabulary, pack, unpack } from '../encoding/codec.mjs'
import { restore } from './semantic.mjs'
import { read } from './wire.mjs'
import { build } from '../compact/compiler.mjs'
const json = (p) => JSON.parse(readFileSync(p + '.json'))
const corpus = json('corpus'),
  streams = json('streams')
const books = Object.fromEntries(
  Object.entries(json('books')).map(([name, v]) => [name, vocabulary(v)])
)
const keys = ['prefix', 'dag', 'frame', 'typed', 'relation']
const trials = 12
const raw = [],
  rows = [],
  runs = []
function replay(c, models) {
  const base = build(c.src).machine
  let checks = 0
  function compare() {
    for (const m of models) {
      assert.equal(m.title, base.title)
      assert.equal(m.canUndo, base.canUndo)
      assert.deepEqual(m.view, base.view)
    }
  }
  function action(f, expected = true) {
    const r = f(base)
    assert.equal(r, expected)
    for (const m of models) assert.equal(f(m), r)
    compare()
  }
  compare()
  for (const step of c.steps) {
    if (Array.isArray(step)) action((m) => m.press(...step))
    else if (typeof step === 'string') {
      if (step === '~') action((m) => m.undo())
      else if (step === '*') {
        base.reset()
        for (const m of models) m.reset()
        compare()
      } else action((m) => m.press(step.replace(/^-/, '')), !step.startsWith('-'))
    } else
      for (const [name, value] of Object.entries(step)) {
        if (!'=!?@'.includes(name[0])) action((m) => m.set(name, value))
        else {
          const label = name.slice(1)
          for (const m of [base, ...models]) {
            const v = m.view.find((v) =>
              name === '!경고' && c.set === 'oracle' ? v.kind === 'alert' : v.label === label
            )
            const actual =
              name[0] === '@'
                ? m.read(label)
                : name[0] === '!'
                  ? (v?.enabled ?? v?.interactive)
                  : v?.value
            if (name[0] === '?') assert.ok(JSON.stringify(actual)?.includes(String(value)))
            else if (typeof value === 'number') assert.ok(Math.abs(value - actual) < 1e-6)
            else assert.deepEqual(actual, value)
          }
          checks++
        }
      }
  }
  return checks
}
for (const [i, c] of corpus.entries()) {
  const row = { id: c.id, set: c.set, passed: c.passed, steps: c.steps.length }
  const plans = {}
  for (const k of keys) {
    const { book, ids, probeBits } = streams[i][k]
    assert.equal(book, k + (c.set === 'oracle' ? 5 : (c.id - 1) % 5))
    const vocab = books[book],
      bytes = Uint8Array.from(Buffer.from(c.bytes[k], 'base64'))
    const packed = pack(ids)
    assert.deepEqual(vocab.tokenize(bytes), ids)
    assert.deepEqual(vocab.detokenize(unpack(packed)), bytes)
    plans[k] = () => {
      const b = vocab.detokenize(unpack(packed))
      const tree = k === 'dag' || k === 'prefix' ? decode(b) : restore(read(b, k, c.text), k)
      return instantiate(tree)
    }
    row[k] = { tokens: ids.length, bits: ids.length * 11, bytes: packed.length, probeBits }
  }
  try {
    row.checks = replay(
      c,
      keys.map((k) => plans[k]())
    )
  } catch (e) {
    console.error(c.set, c.id)
    throw e
  }
  runs.push(plans)
  rows.push(row)
}
console.log('Replay OK')
for (let trial = -3; trial < trials; trial++) {
  for (let i = 0; i < runs.length; i++) {
    const j = (37 * i + (trial + 3) * 11) % runs.length
    for (let k = 0; k < keys.length; k++) {
      const key = keys[(k + i + trial + 5) % keys.length]
      const start = performance.now()
      const m = runs[j][key]()
      assert.ok(m.view.length)
      const ms = performance.now() - start
      if (trial >= 0) raw.push([j, key, +ms.toFixed(6)])
    }
  }
}
const sum = (a) => a.reduce((s, x) => s + x, 0)
function summary(a) {
  a.sort((a, b) => a - b)
  return {
    total: sum(a),
    median: (a[Math.floor((a.length - 1) / 2)] + a[Math.floor(a.length / 2)]) / 2,
    p95: a[Math.ceil(a.length * 0.95) - 1],
    max: a.at(-1),
  }
}
const results = { cpu: os.cpus()[0].model, node: process.version, trials }
for (const set of ['independent', 'oracle']) {
  const group = rows.filter((r) => r.set === set)
  const s = (results[set] = {
    count: group.length,
    passed: group.filter((x) => x.passed).length,
    steps: sum(group.map((x) => x.steps)),
    checks: sum(group.map((x) => x.checks)),
  })
  console.log(set, s)
  for (const k of keys) {
    const r = (s[k] = {
      ms: summary(raw.filter(([i, key]) => key === k && rows[i].set === set).map((t) => t[2])),
    })
    for (const metric in group[0][k]) r[metric] = summary(group.map((x) => x[k][metric]))
    console.log(k, r.tokens.total, r.tokens.median, r.ms.median, r.ms.p95)
  }
  s.reduction = 1 - s.frame.bits.total / s.dag.bits.total
}
const a = results.independent
results.pass =
  a.passed >= 90 && results.oracle.passed >= 27 && a.reduction >= 0.5 && a.frame.ms.median <= 1
console.log(a.reduction, results.pass)
for (const [name, obj] of Object.entries({ results, rows, raw }))
  writeFileSync(name + '.json', JSON.stringify(obj, null, name === 'results' ? 2 : 0) + '\n')
