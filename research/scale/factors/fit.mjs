// Deterministic single-thread SGD. D sees a few hundred additional partial
// labels. In C these exact updates are skipped, leaving the shared rows in
// identical order for both runs. No answer to a development or test request
// is consumed by this file.
import assert from 'node:assert/strict'
import { readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { createHash } from 'node:crypto'
import { gzipSync, gunzipSync } from 'node:zlib'
import { features, offsets, sizes, width, sigmoid, scale } from './reader.js'

const [inputs, dir] = process.argv.slice(2)
const started = performance.now()
const bytes = readFileSync(inputs)
const { released, fragments, labels, source } = JSON.parse(bytes)
const sha = (x) => createHash('sha256').update(x).digest('hex')
assert.equal(released.length, 32768)
assert.equal(fragments.length, 342)
const seed = 713
let state = seed
function shuffle(samples) {
  for (let i = samples.length - 1; i > 0; i--) {
    state = (Math.imul(1664525, state) + 1013904223) >>> 0
    const j = Math.floor(((i + 1) * state) / 2 ** 32)
    ;[samples[i], samples[j]] = [samples[j], samples[i]]
  }
}

const vocab = new Map()
function prepare([text, targets]) {
  let n = 0
  const flat = []
  for (const [term, x] of features(text)) {
    if (!vocab.has(term)) vocab.set(term, width * vocab.size)
    flat.push(vocab.get(term), x)
    n += x * x
  }
  const data = new Float64Array(width).fill(-1)
  for (const [name, values] of Object.entries(targets)) {
    if (name === 'record') {
      data[0] = Number(values)
      continue
    }
    const keys = new Set([values].flat())
    assert([...keys].every((x) => labels[name].includes(x)))
    labels[name].forEach((label, i) => {
      data[offsets[name] + i] = Number(keys.has(label))
    })
  }
  return { xs: new Float64Array(flat), targets: data, normal: 1 / Math.sqrt(n + 2) }
}

const rows = released.map(prepare)
const partial = fragments.map(prepare)
const repeats = 16
const rates = [0.38, 0.29, 0.23, 0.18, 0.13, 0.08]
const schedule = Array.from({ length: rates.length }, () => {
  const ids = [...rows.keys()]
  for (let j = 0; j < repeats; j++) for (const i of partial.keys()) ids.push(-1 - i)
  shuffle(ids)
  return ids
})

const classes = Object.keys(sizes)
function fit(augment) {
  const start = performance.now()
  const weights = new Float64Array(vocab.size * width)
  const z = new Float64Array(width)
  const report = []
  for (const [epoch, rate] of rates.entries()) {
    let loss = 0,
      heads = 0
    for (const id of schedule[epoch]) {
      if (id < 0 && !augment) continue
      const { xs, targets, normal } = id < 0 ? partial[-1 - id] : rows[id]
      z.fill(0)
      for (let f = 0; f < xs.length; f += 2) {
        const j = xs[f],
          x = xs[f + 1]
        for (let k = 0; k < width; k++) z[k] += x * weights[j + k]
      }
      // Replace the logits in z with the negative loss gradient for
      // supervised heads only. Metric presence uses independent Bernoullis.
      for (const name of classes) {
        const begin = offsets[name],
          end = begin + sizes[name]
        if (targets[begin] === -1) {
          z.fill(0, begin, end)
          continue
        }
        if (name === 'metric' || name === 'record') {
          for (let i = begin; i < end; i++) {
            const p = sigmoid(z[i])
            loss -= Math.log(Math.max(1e-15, targets[i] ? p : 1 - p))
            heads++
            z[i] = targets[i] - p
          }
        } else {
          let top = -Infinity,
            sum = 0
          for (let i = begin; i < end; i++) top = Math.max(top, z[i])
          for (let i = begin; i < end; i++) {
            z[i] = Math.exp(z[i] - top)
            sum += z[i]
          }
          for (let i = begin; i < end; i++) {
            const p = z[i] / sum
            if (targets[i]) loss -= Math.log(Math.max(1e-15, p))
            z[i] = targets[i] - p
          }
          heads++
        }
      }
      for (let f = 0; f < xs.length; f += 2) {
        const j = xs[f],
          alpha = xs[f + 1] * rate * normal
        for (let k = 0; k < width; k++) weights[j + k] += alpha * z[k]
      }
    }
    report.push({ epoch: epoch + 1, labels: heads, meanLoss: Number((loss / heads).toFixed(7)) })
  }
  const terms = Object.create(null)
  let stored = 0,
    clipped = 0
  for (const [term, offset] of vocab) {
    const pairs = []
    for (let k = 0; k < width; k++) {
      const rounded = Math.round(weights[offset + k] * scale)
      if (Math.abs(rounded) < 2) continue
      const q = Math.max(-127, Math.min(127, rounded))
      clipped += Number(q !== rounded)
      stored++
      pairs.push(k, q)
    }
    if (pairs.length) terms[term] = pairs
  }
  const model = { version: 1, scale, labels, rows: terms }
  const name = augment ? 'plus' : 'corpus'
  const raw = JSON.stringify(model)
  const packed = gzipSync(raw, { level: 9 })
  const file = join(dir, name + '.json.gz')
  writeFileSync(file, packed, { flag: 'wx' })
  assert.equal(gunzipSync(readFileSync(file)).toString(), raw)
  console.log(name, stored, packed.length, Math.round(performance.now() - start), 'ms')
  return {
    sourceRows: rows.length,
    fragments: augment ? partial.length : 0,
    fragmentRepeats: augment ? repeats : 0,
    terms: Object.keys(terms).length,
    stored,
    clipped,
    sha256: sha(raw),
    report,
  }
}
const log = {
  source,
  inputs: sha(bytes),
  seed,
  rates,
  width,
  scale,
  corpus: fit(false),
  plus: fit(true),
}
writeFileSync(join(dir, 'training.json'), JSON.stringify(log, null, 2) + '\n', { flag: 'wx' })
console.log(
  'End-to-end training and export with prepared input:',
  Math.round(performance.now() - started),
  'ms'
)
