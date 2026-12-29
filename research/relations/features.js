// Lexical features shared by training and inference. Each gram is assigned
// to its last character. Prefix sums can be rolled back across ASR revisions.
import { roles } from './compose.js'
export const relations = Object.keys(roles)
export const targets = Object.values(roles).flat()
export const offsets = relations.map((role) => targets.indexOf(roles[role][0]))
export const weights = [0, 1, 3, 2, 1]
export const windowChars = 8
export function letters(s) {
  return s.replace(/\d+(?:\.\d+)?/g, '#')
}
export function interval(analysis, edge) {
  const center = letters(analysis.normalized.slice(0, edge.anchor + 1)).length
  return [Math.max(0, center - windowChars - 1), center + windowChars]
}
export function visit(s, start, callback) {
  for (let i = start; i < s.length; i++) {
    for (let len = 1; len <= Math.min(4, i + 1); len++)
      callback(s.slice(i + 1 - len, i + 1), i, weights[len])
  }
}
export function bags(analysis, edge, vocab, mask = null) {
  const s = letters(analysis.normalized)
  const [lo, hi] = interval(analysis, edge)
  const all = [],
    local = []
  const bit = 1 << relations.indexOf(edge.role)
  visit(s, 0, (word, i, w) => {
    const id = vocab.get(word)
    if (id === undefined) return
    if (mask && !(mask[id] & bit)) return
    all.push(id * 4 + w)
    if (i >= lo && i < hi) local.push(id * 4 + w)
  })
  return [all, local]
}
