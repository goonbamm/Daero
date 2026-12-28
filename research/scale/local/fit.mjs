// Train two pooling models sequentially. D adds one marked character to
// each positive extra phrase, C skips precisely those updates. No GPU.
import assert from 'node:assert/strict'
import { readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { gzipSync } from 'node:zlib'
import { digest } from '../factors/load.mjs'
import { names, windows, compact, scale } from './positions.js'

const started = performance.now()
const [inputs, output] = process.argv.slice(2)
const read = (path) => readFileSync(new URL(path, import.meta.url))
const bytes = readFileSync(inputs)
const expected = JSON.parse(read('../factors/model/training.json'))
assert.equal(digest(bytes), expected.inputs)
const { released, fragments } = JSON.parse(bytes)
const raw = read('local-phrases.json')
const marked = JSON.parse(raw)
assert.deepEqual(Object.keys(marked).sort(), [...names, 'all'].sort())
const vocab = new Map()
const dim = names.length
let max = 0
function encode(text, y, anchor = -1) {
  const grams = [],
    ends = []
  const seq = windows(text, (i, key) => {
    if (!vocab.has(key)) vocab.set(key, vocab.size * dim)
    grams.push(vocab.get(key))
    ends[i] = grams.length
  })
  const labels = Int32Array.from(names, (k) =>
    k === 'group'
      ? y.scope == null
        ? -1
        : Number(y.scope === 'group')
      : y.metric == null
        ? -1
        : Number(y.metric.includes(k))
  )
  assert(labels.some((x) => x >= 0) && seq.length && anchor < seq.length)
  max = Math.max(max, seq.length)
  return { terms: new Int32Array(grams), ends: new Int32Array(ends), labels, anchor }
}
const rows = released.filter(([, y]) => y.record).map(([text, y]) => encode(text, y))
const short = fragments.filter(([, y]) => y.scope || y.metric).map(([text, y]) => encode(text, y))
const aligned = []
const texts = new Set()
for (const [key, group] of Object.entries(marked)) {
  assert.equal(group.length, 48)
  for (const phrase of group) {
    const match = phrase.match(/^([^\[\]]*)\[([^\[\]]+)\]([^\[\]]*)$/)
    assert(match && !/\d/.test(phrase), phrase)
    const [, prefix, cue, suffix] = match
    const text = prefix + cue + suffix
    assert(text.length >= 2 && text.length <= 32 && !texts.has(compact(text)), phrase)
    texts.add(compact(text))
    const span = compact(cue)
    assert(span.length >= 1 && span.length <= 10, phrase)
    const anchor = compact(prefix).length + Math.floor((span.length - 1) / 2)
    const y = ['group', 'all'].includes(key) ? { scope: key } : { metric: [key] }
    aligned.push(encode(text, y, anchor))
  }
}
const seed = 1234
let state = seed
const rates = [0.21, 0.17, 0.14, 0.11, 0.08, 0.05]
function order() {
  const result = [...rows.keys()]
  for (let j = 0; j < 16; j++) {
    for (const i of short.keys()) result.push(rows.length + i)
    for (const i of aligned.keys()) result.push(-1 - i)
  }
  for (let i = result.length - 1; i > 0; i--) {
    state = (Math.imul(1664525, state) + 1013904223) >>> 0
    const j = Math.floor(((i + 1) * state) / 2 ** 32)
    ;[result[i], result[j]] = [result[j], result[i]]
  }
  return result
}

const schedule = rates.map(order)
const examples = rows.concat(short)
function fit(extra) {
  const start = performance.now()
  const weights = new Float64Array(dim * vocab.size)
  const bias = new Float64Array(dim).fill(-4)
  const z = new Float64Array(max * dim)
  const total = new Float64Array(dim)
  const multiplier = new Float64Array(dim)
  const report = []
  for (const [epoch, rate] of rates.entries()) {
    let loss = 0,
      n = 0
    for (const id of schedule[epoch]) {
      if (id < 0 && !extra) continue
      const { terms, ends, labels, anchor } = id < 0 ? aligned[-1 - id] : examples[id]
      total.fill(0)
      let pos = 0
      // Position j gets one sparse linear score per label.
      for (let j = 0; j < ends.length; j++) {
        const dest = j * dim
        for (let k = 0; k < dim; k++) z[dest + k] = bias[k]
        for (; pos < ends[j]; pos++) {
          const a = terms[pos]
          for (let k = 0; k < dim; k++) z[dest + k] += weights[a + k]
        }
        for (let k = 0; k < dim; k++) {
          z[dest + k] = Math.exp(z[dest + k])
          total[k] += z[dest + k]
        }
      }
      // Each label either occurs at an unknown anchor, occurs at a marked
      // anchor, is absent, or is ignored. Marginalize over unknown anchors.
      for (let k = 0; k < dim; k++) {
        const y = labels[k],
          sum = total[k]
        if (y < 0) {
          multiplier[k] = 0
          continue
        }
        const positive = y === 1 ? (anchor >= 0 ? z[anchor * dim + k] : sum) : 1
        loss += Math.log1p(sum) - Math.log(positive)
        n++
        bias[k] += rate * 0.25 * (y - sum / (1 + sum))
        multiplier[k] = rate * ((y === 1 && anchor < 0 ? 1 / sum : 0) - 1 / (1 + sum))
      }
      pos = 0
      for (let j = 0; j < ends.length; j++) {
        const dest = j * dim
        for (let k = 0; k < dim; k++)
          z[dest + k] = z[dest + k] * multiplier[k] + (anchor === j && labels[k] === 1 ? rate : 0)
        for (; pos < ends[j]; pos++) {
          const a = terms[pos]
          for (let k = 0; k < dim; k++) weights[a + k] += z[dest + k]
        }
      }
    }
    assert(Number.isFinite(loss))
    report.push({ epoch: epoch + 1, labels: n, meanLoss: Number((loss / n).toFixed(7)) })
  }
  const grams = Object.create(null)
  let stored = 0,
    clipped = 0
  for (const [term, index] of vocab) {
    const row = []
    for (let k = 0; k < dim; k++) {
      const rounded = Math.round(scale * weights[index + k])
      if (Math.abs(rounded) < 2) continue
      const q = Math.max(-127, Math.min(127, rounded))
      clipped += Number(rounded !== q)
      row.push(k, q)
      stored++
    }
    if (row.length) grams[term] = row
  }
  const out = { version: 1, scale, bias: Array.from(bias, (x) => Math.round(x * scale)), grams }
  const name = extra ? 'aligned' : 'pooled'
  const raw = JSON.stringify(out)
  const packed = gzipSync(raw, { level: 9 })
  writeFileSync(join(output, name + '.json.gz'), packed, { flag: 'wx' })
  console.log(name, stored, packed.length, Math.round(performance.now() - start), 'ms')
  return {
    rows: rows.length,
    short: short.length,
    aligned: extra ? aligned.length : 0,
    terms: Object.keys(grams).length,
    stored,
    clipped,
    sha256: digest(raw),
    report,
  }
}
const record = {
  seed,
  rates,
  scale,
  names,
  inputs: digest(bytes),
  phrases: digest(raw),
  pooled: fit(false),
  aligned: fit(true),
}
writeFileSync(join(output, 'training.json'), JSON.stringify(record, null, 2) + '\n', { flag: 'wx' })
console.log('Combined time for prepared inputs', Math.round(performance.now() - started), 'ms')
