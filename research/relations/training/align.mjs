// Select local features only if they occurred *inside* a target phrase
// and were predictive in the complete training utterances. For example the
// prompt's domain cannot stand in for the effect of a cutoff.
import assert from 'node:assert/strict'
import { roles } from '../compose.js'
import { normalize } from '../scan.js'
import { letters, visit, relations } from '../features.js'

function spanFor({ role, edges: e, spans: s }) {
  if (role === 'comparison' && (s.earlier || s.through)) return s.earlier || s.through
  if (role === 'effect' || role === 'attach') return s.capRow || s.capReduced || s.pre || s.post
  return s[e[role]]
}
function grams(text) {
  const terms = new Set()
  visit(letters(normalize(text).s), 0, (word) => terms.add(word))
  return terms
}
export function dictionary(rows) {
  const hist = relations.map(() => new Map())
  for (const row of rows) {
    const clause = spanFor(row)
    assert(clause && row.text.includes(clause), 'unlabeled focus ' + row.role)
    const rid = relations.indexOf(row.role),
      which = roles[row.role]
    const span = grams(clause)
    for (const word of grams(row.text)) {
      const counts = hist[rid].get(word) ?? { hits: 0, by: which.map(() => 0) }
      if (span.has(word)) counts.hits++
      counts.by[which.indexOf(row.edges[row.role])]++
      hist[rid].set(word, counts)
    }
  }
  const words = new Map()
  for (const [idx, map] of hist.entries()) {
    for (const [gram, { hits, by }] of map) {
      const total = by.reduce((a, b) => a + b, 0)
      const peak = Math.max(...by)
      const expected = total / by.length
      const z = (peak - expected) / Math.sqrt(expected * (1 - 1 / by.length))
      if (hits < 3 || hits / total < 0.45 || z < 2 || peak / total < 1 / by.length + 0.2) continue
      const record = words.get(gram) ?? { mask: 0, freq: 0 }
      record.mask |= 1 << idx
      record.freq += hits
      words.set(gram, record)
    }
  }
  const eligible = [...words]
    .sort(([w, a], [v, b]) => b.freq - a.freq || (w < v ? -1 : 1))
    .slice(0, 3072)
  return { vocab: eligible.map(([w]) => w), mask: eligible.map(([, a]) => a.mask) }
}
