// Research-only implementation of the two published Records classifiers.
// Compile their dictionaries into one trie. No learned coefficients change.
// Each terminal packs the sentence feature and all center-relative features.
import {
  scale as sentenceScale,
  width,
  wordsFor,
  sigmoid,
  offsets,
  assemble,
} from '../factors/reader.js'
import { scale as localScale, compact, names, cutoffs } from '../local/positions.js'

const maxLength = 270
const gramScale = [0, 0.55, 1, 0.9, 0.7]
const columns = names.length

export function pack(base, local) {
  if (base.scale !== sentenceScale || local.scale !== localScale) throw Error('Unrecognized scale')
  let size = 0
  const make = () => {
    size++
    return { children: Object.create(null), local: [], sentence: null }
  }
  const root = make()
  function node(gram) {
    let t = root
    for (const ch of gram) t = t.children[ch] ??= make()
    return t
  }
  for (const [key, row] of Object.entries(base.rows)) node(key).sentence = row
  for (const [key, row] of Object.entries(local.grams)) {
    const delta = Number(key[0]) * columns
    const list = node(key.slice(1)).local
    for (let j = 0; j < row.length; j += 2) list.push(delta + row[j], row[j + 1])
  }

  // Breadth-first ordering makes the child of edge j node j+1.
  // Only the build step needs the allocation-heavy JS dictionary.
  if (size >= 65536) throw RangeError('Index overflow')
  const nodes = [root],
    edges = new Uint16Array(size + 1),
    chars = new Uint16Array(size - 1)
  const offsets = new Uint32Array(size + 1),
    weights = []
  for (const [i, t] of nodes.entries()) {
    edges[i] = nodes.length - 1
    for (const ch of Object.keys(t.children).sort()) {
      chars[nodes.length - 1] = ch.charCodeAt(0)
      nodes.push(t.children[ch])
    }
    offsets[i] = weights.length
    if (t.sentence) weights.push(...t.sentence)
    for (let k = 0; k < t.local.length; k += 2) weights.push(width + t.local[k], t.local[k + 1])
  }
  edges[size] = nodes.length - 1
  offsets[size] = weights.length
  if (weights.some((x) => !Number.isInteger(x) || x < -128 || x > 127))
    throw RangeError('Weight overflow')
  return {
    edges,
    chars,
    offsets,
    weights: Int8Array.from(weights),
    bias: local.bias,
    labels: base.labels,
  }
}

// Consume only trusted, locally packed data. No remote deserialization.
export function open({ edges, chars, offsets, weights, bias, labels }) {
  const size = edges.length - 1
  function next(state, code) {
    let lo = edges[state],
      hi = edges[state + 1]
    while (lo < hi) {
      const mid = (lo + hi) >>> 1
      if (chars[mid] === code) return mid + 1
      if (chars[mid] < code) lo = mid + 1
      else hi = mid
    }
    return -1
  }
  // One cursor per utterance. Rewind at the left boundary of any changed
  // 4-gram. Earlier sentence starts and center scores are then immutable.
  function cursor() {
    const seen = new Uint8Array(size)
    const firsts = []
    const marks = new Uint16Array(maxLength + 1)
    const sentence = new Float64Array((maxLength + 1) * width)
    const logits = new Int32Array(maxLength * columns)
    const odds = new Float64Array((maxLength + 1) * columns)
    const peak = new Int16Array((maxLength + 1) * columns)
    peak.fill(-1, 0, columns)
    for (let j = 0; j < offsets[1]; j += 2) sentence[weights[j]] = weights[j + 1] / sentenceScale
    let previous = ''

    function read(text, reuse = true) {
      if (typeof text !== 'string' || text.length > maxLength) throw RangeError('Too long')
      const word = compact(text),
        n = word.length
      if (n > maxLength) throw RangeError('Normalized input too long')
      let common = 0
      if (reuse) while (common < n && previous[common] === word[common]) common++
      const keep = common === n && common === previous.length ? n : Math.max(0, common - 3)
      previous = word
      while (firsts.length > marks[keep]) seen[firsts.pop()] = 0
      for (let i = keep; i < n; i++) logits.set(bias, i * columns)

      // A center at keep may receive evidence from a start at keep - 3.
      for (let i = Math.max(0, keep - 3); i < n; i++) {
        const out = (i + 1) * width
        if (i >= keep) sentence.copyWithin(out, i * width, out)
        let t = 0
        for (let j = i; j < Math.min(i + 4, n); j++) {
          t = next(t, word.charCodeAt(j))
          if (t < 0) break
          if (j < keep) continue
          const x = gramScale[j - i + 1],
            fresh = i >= keep && !seen[t]
          let added = false
          for (let k = offsets[t]; k < offsets[t + 1]; k += 2) {
            const col = weights[k],
              q = weights[k + 1]
            if (col < width) {
              if (fresh) {
                sentence[out + col] += (x * q) / sentenceScale
                added = true
              }
            } else {
              const at = i * columns + col - width
              if (at >= keep * columns) logits[at] += q
            }
          }
          if (added) {
            seen[t] = 1
            firsts.push(t)
          }
        }
        if (i >= keep) marks[i + 1] = firsts.length
      }
      // Reuse left-to-right sums without subtracting old floating-point terms.
      for (let i = keep; i < n; i++)
        for (let k = 0; k < columns; k++) {
          const at = i * columns + k,
            best = peak[at]
          odds[at + columns] = odds[at] + Math.exp(logits[at] / localScale)
          peak[at + columns] = best < 0 || logits[at] > logits[best * columns + k] ? i : best
        }
      const evidence = names.map((name, k) => {
        const j = n * columns + k,
          sum = odds[j],
          at = peak[j] < 0 ? null : peak[j]
        return { name, probability: sum / (1 + sum), at, anchor: word[at] }
      })
      return { scores: sentence.slice(n * width, (n + 1) * width), evidence }
    }
    function reset() {
      previous = ''
      // Reset the cursor including all retained user-derived buffers.
      firsts.length = 0
      marks.fill(0)
      seen.fill(0)
      sentence.fill(0, width)
      logits.fill(0)
      odds.fill(0)
      peak.fill(-1)
    }
    const bufferBytes = [seen, marks, sentence, logits, odds, peak].reduce(
      (n, x) => n + x.byteLength,
      0
    )
    return { read, reset, bufferBytes }
  }
  return { cursor, size, labels }
}

// Copy of the frozen decision rules with only the score provider changed.
// Includes the same early rejections. The original planner remains untouched.
export function planner({ labels }, cursor, reuse) {
  return (text) => {
    const words = wordsFor(text)
    if (!words || /\d\s*(?:억|만|천|백)/.test(text)) return null
    const literals = []
    for (const [i, w] of words.entries()) if (/^\d/.test(w)) literals.push(i)
    if (literals.length > 1) return null
    const literal = literals[0]
    const threshold = literal === undefined ? null : Number(words[literal])
    if (threshold !== null && (!Number.isFinite(threshold) || threshold > 1e10)) return null
    const { scores: z, evidence } = cursor.read(text, reuse)
    const confidence = sigmoid(z[0])
    if (confidence < 0.65) return null
    const best = (key) =>
      labels[key]
        .map((name, i) => ({ name, value: z[offsets[key] + i] }))
        .sort((a, b) => b.value - a.value)[0].name
    const metrics = evidence
      .slice(0, -1)
      .filter((x) => x.probability >= cutoffs.metrics)
      .sort((a, b) => b.probability - a.probability)
      .map((x) => x.name)
    if (!metrics.length || metrics.length > 2) return null
    return assemble({
      unit: best('unit'),
      scope: evidence.at(-1).probability > cutoffs.scope ? 'group' : 'all',
      metrics,
      condition: threshold === null ? null : best('filter'),
      threshold,
      literal,
      confidence,
    })
  }
}
