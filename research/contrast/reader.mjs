// This model sees only raw text. It has no access to generated roles, programs
// or scores. Each signature is an independent Bernoulli logit trained with BCE.
import weights from './review.json' with { type: 'json' }
const table = new Map(weights.vocab.map((s, i) => [s, i * weights.bias.length]))
const bytes = new Int8Array(Uint8Array.from(atob(weights.data), (c) => c.charCodeAt(0)).buffer)
export function readIntent(text) {
  const features = new Set()
  for (const token of text
    .toLowerCase()
    .replace(/[0-9]+/g, '#')
    .match(/[가-힣a-z#]+/g) ?? []) {
    const s = '_' + token + '_'
    for (let i = 0; i < s.length; i++)
      for (let n = 2; n <= 4 && i + n <= s.length; n++) {
        const off = table.get(s.slice(i, i + n))
        if (off !== undefined) features.add(off)
      }
  }
  const logits = new Int32Array(weights.bias.length)
  for (const off of features) for (let i = 0; i < logits.length; i++) logits[i] += bytes[off + i]
  const scale = 1 / Math.sqrt(features.size || 1)
  const plan = {},
    margin = {},
    scores = {},
    indices = []
  let off = 0
  for (const [role, options] of Object.entries(weights.axes)) {
    const vals = options.map(
      (name, i) => weights.bias[off + i] + weights.scales[off + i] * scale * logits[off + i]
    )
    const top = Math.max(...vals),
      index = vals.indexOf(top)
    plan[role] = options[index]
    indices.push(index)
    scores[role] = +top.toFixed(4)
    margin[role] = +(top - Math.max(...vals.filter((_, i) => i !== index))).toFixed(4)
    off += options.length
  }
  return { plan, margin, scores, indices, features: features.size }
}
