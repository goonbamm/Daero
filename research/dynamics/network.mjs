// CPU-only inference, shared by the browser and benchmark. No ML runtime dependency.
import model from './model.json' with { type: 'json' }
const { vocab, heads } = model
const d = 24
const w = Object.fromEntries(
  Object.entries(model.w).map(([k, rows]) => [
    k,
    Array.isArray(rows[0]) ? rows.map((r) => Float64Array.from(r)) : Float64Array.from(rows),
  ])
)
const idx = new Map(vocab.map((v, i) => [v, i]))
const dot = (x, y, i, j, n) => {
  let a = 0
  for (let k = 0; k < n; k++) a += x[i + k] * y[j + k]
  return a
}
function linear(x, name) {
  const rows = w[name + '.weight'],
    y = w[name + '.bias'].slice()
  for (let i = 0; i < rows.length; i++) y[i] += dot(x, rows[i], 0, 0, x.length)
  return y
}
function norm(a, b, name) {
  let mean = 0,
    varsum = 0
  for (let i = 0; i < d; i++) mean += a[i] += b[i]
  mean /= d
  for (let i = 0; i < d; i++) varsum += (a[i] - mean) ** 2
  const inv = 1 / Math.sqrt(varsum / d + 1e-5),
    scale = w[name + '.weight'],
    bias = w[name + '.bias']
  for (let i = 0; i < d; i++) a[i] = (a[i] - mean) * inv * scale[i] + bias[i]
  return a
}
function softmax(x) {
  const max = Math.max(...x)
  let total = 0
  for (let i = 0; i < x.length; i++) total += x[i] = Math.exp(x[i] - max)
  for (let i = 0; i < x.length; i++) x[i] /= total
  return x
}
const memory = w['emb.weight'].map((x) => linear(x, 'qkv'))
export function forward(ids) {
  const kv = ids.map((i) => memory[i])
  return kv.map((query, n) => {
    const c = new Float64Array(24)
    for (let i = 0; i < 24; i += 8) {
      const weights = softmax(kv.map((k) => dot(query, k, i, 24 + i, 8) / Math.sqrt(8)))
      for (let j = 0; j < kv.length; j++)
        for (let k = i; k < i + 8; k++) c[k] += weights[j] * kv[j][48 + k]
    }
    const a = norm(linear(c, 'mix'), w['emb.weight'][ids[n]], 'norm')
    return linear(
      norm(
        linear(
          linear(a, 'up').map((x) => Math.max(0, x)),
          'down'
        ),
        a,
        'final'
      ),
      'out'
    )
  })
}
export function generate(events) {
  if (events.length > 48 || !events.length) throw new TypeError('length')
  const ids = events.map(({ word }) => idx.get(word))
  if (ids.some((x) => !x)) throw new TypeError('word')
  return forward(ids).flatMap((v, i) => {
    let j = 0
    const [op, target, source, guard] = heads.map((h) => {
      const a = v.slice(j, (j += h.length))
      return h[a.indexOf(Math.max(...a))]
    })
    const { word, ...props } = events[i]
    return op === 'skip' ? [] : [{ ...props, op, target, source, guard }]
  })
}
