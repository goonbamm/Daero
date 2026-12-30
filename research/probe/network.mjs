// Weighted character n-grams. No examples, lookups of complete requests, or server.
export function predictor(model) {
  const { vocab, axes, scales, bias } = model
  const bytes = new Int8Array(Uint8Array.from(atob(model.data), (c) => c.charCodeAt(0)).buffer)
  const dim = bias.length
  if (bytes.length !== vocab.length * dim || scales.length !== dim) throw Error('Weight dimensions')
  const table = new Map(vocab.map((s, i) => [s, i * dim]))
  const heads = Object.entries(axes)
  return function predict(text) {
    const clean = text
      .normalize('NFKC')
      .toLowerCase()
      .replace(/[0-9]+(?:[.,][0-9]+)*/g, '#')
      .replace(/[^가-힣a-z#]/g, '')
    const s = '^' + clean + '$',
      features = new Set()
    for (let i = 0; i < s.length; i++)
      for (let j = i + 1; j <= Math.min(s.length, i + 3); j++) {
        const id = table.get(s.slice(i, j))
        if (id !== undefined) features.add(id)
      }
    const sums = new Int32Array(dim)
    for (const id of features) for (let k = 0; k < dim; k++) sums[k] += bytes[id + k]
    const scale = 1 / Math.sqrt(Math.max(1, features.size))
    const logits = bias.map((b, i) => b + sums[i] * scale * scales[i])
    const plan = {},
      confidence = {},
      indices = []
    let start = 0
    for (const [key, names] of heads) {
      const part = logits.slice(start, start + names.length),
        best = Math.max(...part)
      const i = part.indexOf(best)
      indices.push(i)
      plan[key] = names[i]
      confidence[key] = +(1 / part.reduce((sum, v) => sum + Math.exp(v - best), 0)).toFixed(5)
      start += names.length
    }
    return { plan, confidence, indices, features: features.size }
  }
}
