// Partial supervision of record intent. One sparse score vector is shared by
// all heads. There are no example lookups and no text-dependent app recipes.
import { mentionsMedication, missingCapability } from '../../../public/capabilities.js'
import { compileSlots } from '../../../public/flow-ops.js'

export const sizes = { record: 1, unit: 8, metric: 5, scope: 2, filter: 4 }
export const width = Object.values(sizes).reduce((a, b) => a + b, 0)
export const offsets = {}
let at = 0
for (const [k, n] of Object.entries(sizes)) {
  offsets[k] = at
  at += n
}
export const scale = 32
const gramScale = [0, 0.55, 1, 0.9, 0.7]

export function features(text) {
  const s = text
    .normalize('NFC')
    .toLowerCase()
    .replace(/\d+(?:\.\d+)?/g, '#')
    .replaceAll(/[^가-힣a-z#]/g, '')
  const out = new Map([['', 1]])
  for (let i = 0; i < s.length; i++)
    for (let n = 1; n <= Math.min(4, s.length - i); n++) out.set(s.slice(i, i + n), gramScale[n])
  return out
}

// Same input policy as public/flow.js, checked against that source by tests.
export function wordsFor(text) {
  if (
    typeof text !== 'string' ||
    text.length > 270 ||
    !/[가-힣]/.test(text) ||
    mentionsMedication(text) ||
    missingCapability(text) ||
    /[-−]\s*\d|마이너스\s*\d|\d\s*(?:억|만|천|백)(?:원|개|명|장|\s|$)|\d,(?!\d{3}(?!\d))\d/.test(
      text
    ) ||
    /비밀번호|카드번호|처방|송금해|결제해|진단|타이머|스톱워치|알람|대신|아까|이전 앱|[{}<>;=]|\n/.test(
      text
    )
  )
    return null
  const words = text
    .normalize('NFC')
    .replace(/(?<=\d),(?=\d)/g, '')
    .match(/[가-힣a-zA-Z]+|[0-9]+(?:\.[0-9]+)?/g)
  if (!words || words.length > 48) return null
  return words
}

export function scores(model, text) {
  const out = new Float64Array(width)
  for (const [term, x] of features(text)) {
    if (!Object.hasOwn(model.rows, term)) continue
    const v = model.rows[term]
    for (let i = 0; i < v.length; i += 2) out[v[i]] += (x * v[i + 1]) / scale
  }
  return out
}

export const sigmoid = (x) => 1 / (1 + Math.exp(-x))

export function readFactors(model, text) {
  const words = wordsFor(text)
  if (!words) return null
  // A single literal is copied verbatim. Reject multiplied Korean numerals
  // even when the unit isn't one of the examples in the general guard.
  if (/\d\s*(?:억|만|천|백)/.test(text)) return null
  const numbers = []
  for (const [i, w] of words.entries()) if (/^\d/.test(w)) numbers.push(i)
  if (numbers.length > 1) return null
  const literal = numbers[0]
  const threshold = literal === undefined ? null : Number(words[literal])
  if (threshold !== null && (!Number.isFinite(threshold) || threshold > 1e10)) return null
  const z = scores(model, text)
  function head(k) {
    return model.labels[k]
      .map((name, i) => ({ name, value: z[offsets[k] + i] }))
      .sort((a, b) => b.value - a.value)
  }
  const confidence = sigmoid(z[0])
  const units = head('unit'),
    filters = head('filter'),
    scopes = head('scope'),
    metrics = head('metric')
  const picked = metrics.filter((x) => sigmoid(x.value) >= 0.4)
  if (confidence < 0.65 || !picked.length || picked.length > 2) return null
  return {
    unit: units[0].name,
    scope: scopes[0].name,
    metrics: picked.map((x) => x.name),
    condition: threshold === null ? null : filters[0].name,
    threshold,
    literal,
    confidence,
  }
}

// Pure lowering of five facts into the same typed graph consumed by Flow.
// No text, goal IDs, test data, weights or browser code enter this stage.
export function assemble({ unit, scope, metrics, condition, threshold, literal, confidence }) {
  const nodes = Array.from({ length: 16 }, () => ({
    op: 'none',
    scope: 'scalar',
    unit: '값',
    args: [],
  }))
  const put = (i, op, args = [], s = 'scalar') => Object.assign(nodes[i], { op, args, scope: s })
  put(0, 'input', [], 'row').unit = unit
  const keys = scope === 'group' ? [2] : []
  if (keys.length) put(2, 'key', [], 'row')
  put(4, 'rows')
  if (condition) {
    Object.assign(put(5, 'fixed'), { unit: '기준', value: threshold, at: literal })
    put(8, condition, [0, 5], 'row')
  }
  put(9, 'space', [4])
  metrics.forEach((m, i) => put(10 + i * 2, m, [m === 'count' ? 4 : 0, ...keys], scope))
  put(15, 'insert', [4, 9])
  const source = compileSlots(nodes)
  return source ? { nodes, source, confidence, rank: 1 } : null
}

export function makeReader(model) {
  if (model.version !== 1 || model.scale !== scale) throw Error('Unknown record model')
  return (text) => {
    const factors = readFactors(model, text)
    return factors ? assemble(factors) : null
  }
}
