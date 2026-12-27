// Train a multi-output linear model by dual ridge regression. All labels are
// solved together. No test data, remote model, randomness or dependencies.
import assert from 'node:assert/strict'

export function ridge(data, features) {
  const columns = new Set([...data.values()].flatMap((s) => [...s]))
  const targets = [...columns].sort()
  const n = data.size,
    d = targets.length
  const x = [...data.keys()].map((k) => features(k))
  const y = [...data.values()].map((s) => Float64Array.from(targets, (t) => Number(s.has(t))))

  // Solve (XX' + λI)A = Y by Cholesky decomposition. The positive ridge
  // penalty also handles duplicate vectors. The shipped model is W = X'A.
  const l = Array.from({ length: n }, (_, i) => new Float64Array(i + 1))
  for (let i = 0; i < n; i++) {
    const row = l[i]
    for (let j = 0; j <= i; j++) {
      const other = l[j]
      let score = i === j ? 0.12 : 0
      for (const [feature, value] of x[i]) score += value * (x[j].get(feature) ?? 0)
      for (let k = 0; k < j; k++) score -= row[k] * other[k]
      row[j] = i === j ? Math.sqrt(score) : score / other[j]
      assert.ok(Number.isFinite(row[j]))
    }
  }
  function subtract(row, weight, from) {
    if (!weight) return
    for (let k = 0; k < d; k++) row[k] -= weight * from[k]
  }
  for (let i = 0; i < n; i++) {
    for (let j = 0; j < i; j++) subtract(y[i], l[i][j], y[j])
    for (let k = 0; k < d; k++) y[i][k] /= l[i][i]
  }
  const weights = new Map()
  for (let i = n - 1; i >= 0; i--) {
    for (let j = i + 1; j < n; j++) subtract(y[i], l[j][i], y[j])
    for (let k = 0; k < d; k++) y[i][k] /= l[i][i]
    for (const [feature, value] of x[i]) {
      const row = weights.get(feature) ?? new Float64Array(d)
      for (let k = 0; k < d; k++) row[k] += value * y[i][k]
      weights.set(feature, row)
    }
  }
  const sparse = {}
  for (const feature of [...weights.keys()].sort()) {
    const pairs = []
    weights.get(feature).forEach((w, k) => {
      const q = Math.round(w * 256)
      if (Math.abs(q) >= 10) pairs.push(k, q)
    })
    if (pairs.length) sparse[feature] = pairs
  }
  return { targets, sparse }
}
