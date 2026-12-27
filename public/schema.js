import { isProgram } from './program.js'
import { parseFormula } from './formula.js'
// The renderer and the server share the same allowlist. No code, URLs or styles.
const int = (n, max, min = 1) => Number.isInteger(n) && n >= min && n <= max
const str = (s, max) => typeof s === 'string' && s.trim().length > 0 && s.length <= max
const only = (obj, keys) =>
  obj &&
  typeof obj === 'object' &&
  !Array.isArray(obj) &&
  Object.getPrototypeOf(obj) === Object.prototype &&
  Object.keys(obj).every((key) => keys.includes(key))

function field(f) {
  return (
    f &&
    only(f, ['label', 'kind', 'unit']) &&
    str(f.label, 16) &&
    ['number', 'text', 'date'].includes(f.kind) &&
    (!('unit' in f) || (f.kind === 'number' && str(f.unit, 8)))
  )
}

export function validSpec(s) {
  if (!s || typeof s !== 'object') return false
  switch (s.type) {
    case 'program':
      return only(s, ['type', 'source']) && isProgram(s.source)
    case 'timer':
      return only(s, ['type', 'seconds', 'rest']) && int(s.seconds, 5999) && int(s.rest, 5999)
    case 'split':
      return (
        only(s, ['type', 'amount', 'people']) &&
        int(s.people, 99) &&
        (int(s.amount, 999999999, 0) || (only(s.amount, ['sum']) && str(s.amount.sum, 16)))
      )
    case 'counter':
      return only(s, ['type', 'goal']) && int(s.goal, 999)
    case 'calculator':
      return (
        only(s, ['type', 'title', 'formula']) &&
        str(s.title, 36) &&
        Boolean(parseFormula(s.formula))
      )
    case 'notes':
      return only(s, ['type'])
    case 'checklist':
      return (
        only(s, ['type', 'items']) &&
        Array.isArray(s.items) &&
        s.items.length <= 20 &&
        Array.from(s.items).every((item) => str(item, 80))
      )
    case 'tracker':
      return (
        only(s, ['type', 'title', 'fields']) &&
        str(s.title, 36) &&
        Array.isArray(s.fields) &&
        int(s.fields.length, 4) &&
        Array.from(s.fields).every(field) &&
        new Set(s.fields.map((f) => f.label)).size === s.fields.length
      )
    default:
      return false
  }
}

export function valid(specs) {
  if (!Array.isArray(specs) || specs.length > 8 || !Array.from(specs).every(validSpec)) return false
  const seen = new Map()
  for (const item of specs) {
    if (seen.has(item.type)) return false
    if (item.type === 'split' && typeof item.amount === 'object') {
      // Only one direction is allowed. Every prefix must be renderable.
      const field = seen.get('tracker')?.fields.find((f) => f.label === item.amount.sum)
      if (field?.kind !== 'number' || (field.unit && !['원', 'KRW'].includes(field.unit)))
        return false
    }
    seen.set(item.type, item)
  }
  return true
}

// Metadata follows the in-memory proposal. Wire records keep their strict
// shape. Neither raw transcripts nor generated apps enter a global cache.
const proposals = new WeakMap()
export function proposalFor(specs) {
  const goal = proposals.get(specs)
  return goal && specs.length === 1 && specs[0]?.source === goal.source ? goal : null
}
export function markProposal(specs, goal) {
  if (goal) proposals.set(specs, goal)
  return specs
}
