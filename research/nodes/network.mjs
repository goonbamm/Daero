// CPU-only inference, shared by the browser and benchmark. No ML runtime dependency.
import model from './model.json' with { type: 'json' }
const { vocab, types, refs, slots } = model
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
const memory = w['emb.weight'].map((x) => linear(x, 'kv'))
export function forward(ids) {
  const kv = ids.map((i) => memory[i])
  return w.queries.map((query) => {
    const c = new Float64Array(24)
    for (let i = 0; i < 24; i += 8) {
      const weights = softmax(kv.map((k) => dot(query, k, i, i, 8) / Math.sqrt(8)))
      for (let j = 0; j < kv.length; j++)
        for (let k = i; k < i + 8; k++) c[k] += weights[j] * kv[j][24 + k]
    }
    const a = norm(linear(c, 'mix'), query, 'norm')
    const inner = linear(a, 'up').map((x) => Math.max(0, x))
    return linear(norm(linear(inner, 'down'), a, 'final'), 'out')
  })
}
export function generate(tokens) {
  const ids = tokens.map((x) => idx.get(x))
  if (!ids.length || ids.some((x) => !x) || ids.length > 14) throw new TypeError('tokens')
  return forward(ids).flatMap((v, i) => {
    let j = 0
    const take = (labels) => {
      const a = v.slice(j, (j += labels.length))
      return labels[a.indexOf(Math.max(...a))]
    }
    const op = take(types),
      target = take(refs),
      source = take(refs)
    return op === 'none' ? [] : [{ id: slots[i], op, target, source }]
  })
}
