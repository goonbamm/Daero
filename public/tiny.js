// CPU decoder for the experimental conditional language model. No example
// dictionary or program fragments other than the learned token vocabulary.
import data from './tiny-weights.js'
import { markProposal, valid } from './schema.js'
import { missingCapability, mentionsMedication } from './capabilities.js'
import { createMachine } from './program.js'

const vec = (n) => new Float32Array(n)
const cache = load()
function load() {
  const keys = new Map(data.vocab.map((g, i) => [g, i]))
  const [words, embedding, input, recur, bias, hBias, head, offset] = data.weights.map(
    ([, scale, b64]) => {
      const raw = atob(b64)
      const w = vec(raw.length)
      for (let j = 0; j < w.length; j++) w[j] = ((raw.charCodeAt(j) << 24) >> 24) * scale
      return w
    }
  )
  // Factor W[embedding; context] into a lookup and one projection per request.
  const lookup = vec(data.tokens.length * 192)
  for (let id = 0; id < data.tokens.length; id++) {
    const token = embedding.subarray(id * 32, id * 32 + 32)
    for (let j = 0; j < 192; j++) lookup[id * 192 + j] = dot(input, 80 * j, token, 32)
  }
  return { keys, words, lookup, input, recur, bias, hBias, head, offset }
}
function dot(w, j, x, n) {
  let v = 0
  for (let i = 0; i < n; i++) v += w[j + i] * x[i]
  return v
}
const sigmoid = (x) => 1 / (1 + Math.exp(-x))

export function decode(text, threshold = 0) {
  if (typeof text !== 'string' || text.length > 180 || !/[가-힣]/.test(text)) return null
  const m = cache
  const s = text.replace(/[^가-힣0-9]/g, '')
  const seen = new Set()
  const x = vec(80)
  for (const k of [2, 3])
    for (let j = 0; j <= s.length - k; j++) {
      const id = m.keys.get(s.slice(j, j + k))
      if (!id || seen.has(id)) continue
      seen.add(id)
      for (let i = 0; i < 48; i++) x[32 + i] += m.words[id * 48 + i]
    }
  if (!seen.size) return null
  for (let i = 32; i < 80; i++) x[i] = Math.tanh(x[i])
  const h = vec(64),
    a = vec(192),
    b = vec(192),
    scores = vec(data.tokens.length)
  const context = x.subarray(32)
  const projection = vec(192)
  for (let j = 0; j < 192; j++) projection[j] = m.bias[j] + dot(m.input, j * 80 + 32, context, 48)
  let id = 1,
    source = '',
    confidence = 1
  for (let step = 0; step < 96; step++) {
    for (let j = 0; j < 192; j++) {
      a[j] = projection[j] + m.lookup[id * 192 + j]
      b[j] = m.hBias[j] + dot(m.recur, j * 64, h, 64)
    }
    for (let j = 0; j < 64; j++) {
      const r = sigmoid(a[j] + b[j]),
        z = sigmoid(a[64 + j] + b[64 + j])
      h[j] = z * h[j] + (1 - z) * Math.tanh(a[128 + j] + r * b[128 + j])
    }
    id = 0
    for (let j = 0; j < scores.length; j++) {
      scores[j] = m.offset[j] + dot(m.head, j * 64, h, 64)
      if (scores[j] > scores[id]) id = j
    }
    let mass = 0
    for (const v of scores) mass += Math.exp(v - scores[id])
    confidence = Math.min(confidence, 1 / mass)
    if (confidence < threshold) return null
    if (id === 0) return { source, confidence, steps: step + 1 }
    if (id === 1) return null
    source += data.tokens[id]
  }
  return null
}

export function tinyPlan(text) {
  if (
    typeof text !== 'string' ||
    text.length > 180 ||
    missingCapability(text) ||
    mentionsMedication(text) ||
    /비밀번호|비밀키|카드번호|처방|송금|결제|진단|자동으로 보내/.test(text)
  )
    return null
  const result = decode(text, 0.65)
  if (!result) return null
  const { source } = result
  const specs = [{ type: 'program', source }]
  if (!valid(specs)) return null
  try {
    if (!createMachine(source).view.length) return null
  } catch {
    return null
  }
  return markProposal(
    specs,
    Object.freeze({
      source,
      caption: source.split('\n')[0].slice(4),
      isolated: true,
      examples: [],
      features: ['tiny-lm'],
      interpretation: ['실험용 언어 모델이 제안한 앱입니다. 조건과 계산을 확인하세요.'],
    })
  )
}
export { tinyPlan as TINY_PLANNER }
