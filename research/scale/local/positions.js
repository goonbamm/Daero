// Each Korean character is an alignment candidate for a local request cue.
// All grams crossing the center have a learned weight shared across positions.
import { assemble, scores, offsets, wordsFor, sigmoid } from '../factors/reader.js'
export const names = ['sum', 'mean', 'min', 'max', 'count', 'group']
export const scale = 32
// Shared across the two models. The calibration set is separate from the
// unseen goals. These transformed scores are not calibrated probabilities.
export const cutoffs = { metrics: 0.1, scope: 0.25 }

export function compact(text) {
  return text
    .normalize('NFC')
    .toLowerCase()
    .replace(/\d+(?:\.\d+)?/g, '#')
    .replace(/[^가-힣a-z#]/g, '')
}

export function windows(text, feature) {
  const word = compact(text)
  for (let center = 0; center < word.length; center++) {
    for (let start = Math.max(0, center - 3); start <= center; start++) {
      for (let end = center + 1; end <= Math.min(word.length, start + 4); end++) {
        feature(center, String(center - start) + word.slice(start, end))
      }
    }
  }
  return word
}

// Soft pooling over potential locations. This is sigmoid(logsumexp(z)),
// written as a sum of non-negative odds so two separate classes can fire.
export function evidence(model, text) {
  const positions = []
  const word = windows(text, (i, key) => {
    const z = (positions[i] ??= Float64Array.from(model.bias, (x) => x / scale))
    const sparse = model.grams[key]
    if (sparse) for (let j = 0; j < sparse.length; j += 2) z[sparse[j]] += sparse[j + 1] / scale
  })
  return names.map((name, k) => {
    let odds = 0,
      at = null,
      peak = -Infinity
    for (const [i, row] of positions.entries()) {
      odds += Math.exp(row[k])
      if (row[k] > peak) {
        at = i
        peak = row[k]
      }
    }
    // at is a normalized character offset, not an explanation of causality.
    return { name, probability: odds / (1 + odds), at, anchor: word[at] }
  })
}

export function interpret(base, model, text) {
  const words = wordsFor(text)
  if (!words || /\d\s*(?:억|만|천|백)/.test(text)) return null
  const numbers = []
  for (const [i, w] of words.entries()) if (/^\d/.test(w)) numbers.push(i)
  if (numbers.length > 1) return null
  const literal = numbers[0]
  const threshold = literal === undefined ? null : Number(words[literal])
  if (threshold !== null && (!Number.isFinite(threshold) || threshold > 1e10)) return null
  const z = scores(base, text)
  const confidence = sigmoid(z[0])
  if (confidence < 0.65) return null
  const best = (key) =>
    base.labels[key]
      .map((name, i) => ({ name, value: z[offsets[key] + i] }))
      .sort((a, b) => b.value - a.value)[0].name
  const local = evidence(model, text)
  const picked = local
    .slice(0, -1)
    .filter((x) => x.probability >= cutoffs.metrics)
    .sort((a, b) => b.probability - a.probability)
  if (!picked.length || picked.length > 2) return null
  return {
    unit: best('unit'),
    scope: local.at(-1).probability > cutoffs.scope ? 'group' : 'all',
    metrics: picked.map((x) => x.name),
    condition: threshold === null ? null : best('filter'),
    threshold,
    literal,
    confidence,
  }
}

export function makeLocal(base, model) {
  if (model.version !== 1 || model.scale !== scale || base.version !== 1)
    throw Error('Unrecognized recording model')
  return (text) => {
    const factors = interpret(base, model, text)
    return factors ? assemble(factors) : null
  }
}
