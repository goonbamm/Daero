// CPU-only inference, shared by the browser and benchmark. No ML runtime dependency.
import model from './model.json' with { type: 'json' }
const { vocab, ops, width: d, heads, radius } = model
const w = Object.fromEntries(
  Object.entries(model.weights).map(([k, rows]) => [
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
const rel = (i, j) => Math.min(2 * radius, Math.max(0, radius + j - i))
function softmax(x) {
  const max = Math.max(...x)
  let total = 0
  for (let i = 0; i < x.length; i++) total += x[i] = Math.exp(x[i] - max)
  for (let i = 0; i < x.length; i++) x[i] /= total
  return x
}
export function forward(ids) {
  const n = ids.length,
    depth = d / heads
  const tensor = ids.map((k) => linear(w['embed.weight'][k], 'qkv'))
  const edge = [],
    op = []
  for (let i = 0; i < n; i++) {
    const ctx = new Float64Array(d),
      scores = new Float64Array(n)
    for (let h = 0; h < heads; h++) {
      const off = h * depth
      for (let j = 0; j < n; j++)
        scores[j] =
          dot(tensor[i], tensor[j], off, d + off, depth) / Math.sqrt(depth) +
          w['rel.weight'][rel(i, j)][h]
      softmax(scores)
      for (let j = 0; j < n; j++)
        for (let k = off; k < off + depth; k++) ctx[k] += scores[j] * tensor[j][2 * d + k]
    }
    const a = norm(linear(ctx, 'mix'), w['embed.weight'][ids[i]], 'norm')
    const inner = linear(a, 'up')
    for (let k = 0; k < inner.length; k++) if (inner[k] < 0) inner[k] = 0
    const state = norm(linear(inner, 'down'), a, 'final')
    op.push(linear(state, 'op'))
    edge.push(linear(state, 'edge'))
  }
  const ptr = (h) =>
    ids.map((_, i) =>
      ids.map((id, j) => {
        if (h === 0 ? id < 1 || id > 6 : id < 7 || id > 9) return -1e4
        return (
          dot(edge[i], edge[j], h * 12, 24 + h * 12, 12) / Math.sqrt(12) +
          w['offset.weight'][rel(i, j)][h]
        )
      })
    )
  return [op, ptr(0), ptr(1)]
}
export function predict(tokens, near = false) {
  const ids = tokens.map((t) => idx.get(t.token))
  if (ids.length > 24 || ids.some((k) => k === undefined)) throw new TypeError('token domain')
  const logits = forward(ids)
  return tokens.flatMap((t, i) => {
    if (!t.query) return []
    const p = logits.map((head) => softmax(head[i]))
    const [op, scope, field] = p.map((v) => v.indexOf(Math.max(...v)))
    const before = (type) => tokens.slice(0, i).findLastIndex((x) => x.kind === type)
    return [
      {
        at: i,
        op: ops[op],
        scope: near ? before('scope') : scope,
        field: near ? before('field') : field,
        confidence: [p[0][op], p[1][scope], p[2][field]],
      },
    ]
  })
}
