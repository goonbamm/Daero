import { labels } from './labels.js'
import { quantities, pairs } from './features.js'

// Deterministic feature selection and mini-corpus shuffling. The only
// targets are six labels for the join of two quantities in an expression.
export function events(rows, minimum = 4) {
  const frequency = new Map(),
    records = []
  for (const { request, program } of rows) {
    const input = quantities(request),
      n = input.values.length
    const matrix = labels(program, n)
    for (const { i, j, features } of pairs(input)) {
      for (const k of features.keys()) frequency.set(k, (frequency.get(k) ?? 0) + 1)
      records.push({ features, y: matrix[i * n + j] })
    }
  }
  const codes = [...frequency.keys()]
    .filter((k) => frequency.get(k) >= minimum)
    .sort((a, b) => a - b)
  const ids = new Map(codes.map((key, i) => [key, i * 6]))
  const samples = records.map(({ features, y }) => {
    const loc = [],
      val = []
    for (const [k, x] of features)
      if (ids.has(k)) {
        loc.push(ids.get(k))
        val.push(x)
      }
    return { loc: new Uint32Array(loc), val: new Float32Array(val), y }
  })
  return { codes, samples }
}

export function fit(
  { codes, samples },
  { epochs = 12, rate = 0.12, penalty = 0.0003, seed = 131 } = {}
) {
  const weights = new Float64Array(6 * codes.length)
  const squared = new Float64Array(weights.length).fill(1)
  const scores = new Float64Array(6)
  const order = samples.slice()
  for (let iter = 0; iter < epochs; iter++) {
    for (let i = order.length - 1; i > 0; i--) {
      seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0
      const j = Math.floor((seed / 4294967296) * (i + 1))
      const tmp = order[j]
      order[j] = order[i]
      order[i] = tmp
    }
    for (const { loc, val, y } of order) {
      scores.fill(0)
      for (let i = 0; i < loc.length; i++)
        for (let k = 0; k < 6; k++) scores[k] += weights[loc[i] + k] * val[i]
      const top = Math.max(...scores)
      let norm = 0
      for (let k = 0; k < 6; k++) norm += scores[k] = Math.exp(scores[k] - top)
      for (let k = 0; k < 6; k++) scores[k] = scores[k] / norm - Number(k === y)
      for (let i = 0; i < loc.length; i++) {
        const x = val[i]
        for (let k = 0; k < 6; k++) {
          const p = loc[i] + k
          const g = x * scores[k] + penalty * weights[p]
          squared[p] += g * g
          weights[p] -= (rate * g) / Math.sqrt(squared[p])
        }
      }
    }
  }
  return new Map(codes.map((key, i) => [key, weights.subarray(6 * i, 6 * i + 6)]))
}
