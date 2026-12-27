// A quantity is replaced by @. Direction is significant, the digits
// themselves have no influence on the classification.
import { features, words } from './terms.js'

export function roleKey(raw) {
  return raw
    .split('@')
    .map((part) => words(part).join(' '))
    .join('@')
}

export function roleTerms(key) {
  const both = key.split('@')
  if (both.length === 1) return features(key.split(' '))
  const vector = new Map()
  for (const [direction, side] of both.entries()) {
    if (!side) continue
    const terms = side.split(' ')
    const near = direction ? terms[0] : terms.at(-1)
    const edges = direction ? near.slice(0, 2) : near.slice(-2)
    for (const [k, v] of features(terms)) vector.set(direction + k, v)
    vector.set(direction + '!' + near, 0.55)
    vector.set(direction + '^' + edges, 0.35)
  }
  const norm = Math.hypot(...vector.values()) || 1
  for (const [k, v] of vector) vector.set(k, v / norm)
  return vector
}
