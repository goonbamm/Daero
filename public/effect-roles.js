import { targets, weights } from './effect-weights.js'
import { words } from './terms.js'
import { roleTerms } from './role-terms.js'

function rank(fragments) {
  const best = new Float32Array(targets.length)
  const scores = new Float32Array(targets.length)
  for (const key of fragments) {
    scores.fill(0)
    for (const [f, value] of roleTerms(key)) {
      if (!Object.hasOwn(weights, f)) continue
      const row = weights[f]
      for (let k = 0; k < row.length; k += 2) scores[row[k]] += (value * row[k + 1]) / 256
    }
    for (let i = 0; i < best.length; i++) best[i] = Math.max(best[i], scores[i])
  }
  return targets
    .map((label, i) => [label, best[i]])
    .filter(([, v]) => v > 0.45)
    .sort((a, b) => b[1] - a[1])
}

function contexts({ before, after, unit }) {
  const edge = /[.,!?;:，。0-9]/
  const left = words(before.split(edge).at(-1))
  const right = after.trim().slice(unit.length).split(edge)[0]
  const keys = new Set()
  for (let i = 1; i <= Math.min(4, left.length); i++) keys.add(left.slice(-i).join(' ') + '@')
  function tail(input) {
    const tokens = words(input)
    for (let i = 1; i <= Math.min(tokens.length, 4); i++) {
      const s = tokens.slice(0, i).join(' ')
      keys.add('@' + s)
      // A Korean ending can continue to change in later ASR updates.
      if (/[가-힣]$/.test(s))
        for (let j = 1; j <= Math.min(3, tokens[i - 1].length - 1); j++)
          keys.add('@' + s.slice(0, -j))
    }
  }
  tail(right)
  if (unit && /^[가-힣]/.test(unit)) tail(right.replace(/^(?:으로|[이가을를은는])\s*/, ''))
  return keys
}
export function effectRoles(text, numbers) {
  const terms = words(text)
  const clauses = new Set()
  for (let i = 0; i < terms.length; i++)
    for (let n = i + 1; n <= Math.min(i + 4, terms.length); n++)
      clauses.add(terms.slice(i, n).join(' '))
  const relation = rank(clauses)
  const items = numbers.map((n) => rank(contexts(n)))
  return { relation, items }
}
