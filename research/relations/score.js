// CPU-only inference. The two integer prefix sums are sufficient for exact
// rollback of lexical pooling. All scope decisions are recomputed from the
// full revised sentence, including negation and moved numeric thresholds.
import { interval, letters, offsets, relations, targets, visit } from './features.js'
import { roles } from './compose.js'
import { check } from './codec.js'

const D = 32,
  K = 8
function tensor(data, dims, integer = false) {
  check(
    data &&
      JSON.stringify(data.dims) === JSON.stringify(dims) &&
      Number.isFinite(data.scale) &&
      data.scale > 0
  )
  const n = dims.reduce((x, y) => x * y, 1)
  check(data.bytes.length === Math.ceil(n / 3) * 4)
  const bytes = atob(data.bytes)
  check(bytes.length === n)
  const values = Int8Array.from(bytes, (c) => c.charCodeAt(0))
  return integer ? values : Float64Array.from(values, (x) => x * data.scale)
}
export function loadSelector(model, { reuse = true } = {}) {
  check(model?.version === 1 && ['cp', 'linear'].includes(model.kind) && model.vocab.length <= 3072)
  const vocab = new Map(model.vocab.map((word, i) => [word, i]))
  const t = model.tensors,
    cp = model.kind === 'cp'
  const lex = tensor(t.lexicon, [vocab.size, D], true)
  const dest = tensor(t.destination, [targets.length, D])
  const left = cp ? tensor(t.left, [D, K]) : null
  const right = cp ? tensor(t.right, [D, K]) : null
  const role = cp ? tensor(t.relation, [relations.length, K]) : null
  const bias = cp ? tensor(t.bias, [relations.length]) : null
  // Allocate prefix states per invocation stream. No cross-session store.
  const sums = new Int32Array(361 * D),
    norm = new Int32Array(361)
  let prev = ''
  const x = new Float64Array(D),
    local = new Float64Array(D),
    p = new Float64Array(K)
  const context = new Float64Array(D)
  function project(s) {
    check(s.length <= 360)
    let prefix = 0
    if (reuse) while (prefix < s.length && prev[prefix] === s[prefix]) prefix++
    let end = prefix
    visit(s, prefix, (word, i, w) => {
      if (end === i) {
        sums.copyWithin((i + 1) * D, i * D, (i + 1) * D)
        norm[i + 1] = norm[i]
        end++
      }
      const token = vocab.get(word)
      if (token === undefined) return
      const ix = token * D,
        off = (i + 1) * D
      norm[i + 1] += w * w
      for (let j = 0; j < D; j++) sums[off + j] += lex[ix + j] * w
    })
    prev = reuse ? s : ''
    const scale = t.lexicon.scale / Math.sqrt(norm[s.length] || 1)
    for (let j = 0; j < D; j++) x[j] = sums[s.length * D + j] * scale
  }
  function scoreEdge(a, edge, n) {
    const r = relations.indexOf(edge.role)
    check(r >= 0)
    const [lo, rawHi] = interval(a, edge)
    const hi = Math.min(n, rawHi)
    const scale = t.lexicon.scale / Math.sqrt(norm[hi] - norm[lo] || 1)
    if (cp) p.fill(0)
    for (let j = 0; j < D; j++) {
      const z = (sums[hi * D + j] - sums[lo * D + j]) * scale
      local[j] = x[j] + 0.5 * z
      if (cp) {
        context[j] = 1 + Math.tanh(z)
        for (let k = 0; k < K; k++) p[k] += left[j * K + k] * local[j]
      }
    }
    if (cp) for (let k = 0; k < K; k++) p[k] *= role[r * K + k]
    const values = []
    for (let i = 0; i < roles[edge.role].length; i++) {
      const at = (offsets[r] + i) * D
      let score = cp && i === 0 ? bias[r] : 0
      for (let j = 0; j < D; j++) {
        if (cp) {
          let v = 0
          for (let k = 0; k < K; k++) v += right[j * K + k] * p[k]
          score += dest[at + j] * context[j] * v
        } else score += dest[at + j] * local[j]
      }
      values.push(score)
    }
    return values
  }
  return function score(analysis) {
    const s = letters(analysis.normalized)
    project(s)
    return analysis.choices.map((c) => scoreEdge(analysis, c, s.length))
  }
}
