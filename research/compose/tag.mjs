// Tiny fully convolutional tagger. Padding is zero at every layer, just as
// during batched training. Offsets index Unicode code points (not UTF-16).
import model from './network.json' with { type: 'json' }
const { width: d, tags, dilations, vocab } = model
const ids = new Map(Array.from(vocab, (c, i) => [c, i + 2]))
const weights = new Float32Array(
  Uint8Array.from(atob(model.payload), (c) => c.charCodeAt(0)).buffer
)
let pos = 0
const take = (n) => weights.subarray(pos, (pos += n))
const embedding = take((ids.size + 2) * d)
const layers = dilations.map((stride) => ({ stride, kernel: take(d * d * 3), bias: take(d) }))
const head = take(tags.length * d),
  offset = take(tags.length)
if (pos !== weights.length || pos !== model.params || d % 4) throw new Error('Invalid span model')

function dot(x, ix, w, iw) {
  let z = 0
  for (let end = ix + d; ix < end; ix += 4, iw += 4)
    z += x[ix] * w[iw] + x[ix + 1] * w[iw + 1] + x[ix + 2] * w[iw + 2] + x[ix + 3] * w[iw + 3]
  return z
}
export function label(text) {
  const seq = Array.from(text)
  if (!seq.length || seq.length > 512) return { ids: [], spans: [] }
  const size = d * seq.length
  let a = new Float32Array(size),
    b = new Float32Array(size)
  for (let p = 0; p < seq.length; p++) {
    const i = ids.get(/[0-9]/.test(seq[p]) ? '0' : seq[p]) ?? 1
    a.set(embedding.subarray(i * d, (i + 1) * d), p * d)
  }
  for (const { stride, kernel, bias } of layers) {
    const step = stride * d
    for (let i = 0; i < size; i += d) {
      let sum = 0,
        sq = 0
      for (let j = 0; j < d; j++) {
        const at = j * d
        let z = bias[j] + dot(a, i, kernel, d * d + at)
        if (i >= step) z += dot(a, i - step, kernel, at)
        if (i + step < size) z += dot(a, i + step, kernel, 2 * d * d + at)
        b[i + j] = z
        sum += z
        sq += z * z
      }
      const m = sum / d,
        scale = 1 / Math.sqrt(Math.max(0, sq / d - m * m) + 1e-5)
      for (let j = i; j < i + d; j++) b[j] = a[j] + Math.max(0, (b[j] - m) * scale)
    }
    const temp = a
    a = b
    b = temp
  }
  const spans = [],
    predictions = [],
    logits = new Float64Array(tags.length)
  for (let p = 0; p < seq.length; p++) {
    let best = 0
    for (let j = 0; j < tags.length; j++) {
      logits[j] = offset[j] + dot(a, p * d, head, j * d)
      if (logits[j] > logits[best]) best = j
    }
    predictions.push(best)
    if (!best) continue
    let denom = 0
    for (let j = 0; j < logits.length; j++) denom += Math.exp(logits[j] - logits[best])
    const tag = tags[best],
      last = spans.at(-1)
    if (last?.tag === tag && last.end === p) {
      last.end++
      last.text += seq[p]
      last.score += 1 / denom
    } else spans.push({ tag, text: seq[p], start: p, end: p + 1, score: 1 / denom })
  }
  for (const x of spans) x.score = +(x.score / (x.end - x.start)).toFixed(4)
  return { ids: predictions, spans }
}
