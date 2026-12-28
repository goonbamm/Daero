import { field } from './tokens.js'

// Keep explicit phrases intact when a head noun was detached by the
// tagger. Require a condition introducer and agreement on the field stem.
export function completeEnglish(text, query) {
  const where = query.where.map((cond) => {
    if (!/^\d+(?:\.\d+)?$/.test(cond.value)) return cond
    const column = cond.column.replace(/\s+(?:is|was|exceeds?|above|below|over|under)$/i, '')
    return column !== cond.column && field(column) ? { ...cond, column } : cond
  })
  const result = { ...query, where }
  if (/\bhow many [^?]*\b(?:where|when|whose|with|if)\b/i.test(text))
    return { ...result, op: 'count', target: null }
  const m = text.match(
    /\b(average|mean|total|sum|maximum|minimum|highest|lowest)\s+(?:of\s+)?(?:the\s+)?(.+?)\s+(?:when|where|if|for which|whose|provided that)\b/i
  )
  if (!m || !query.target) return result
  const target = m[2]
  if (!field(target) || /\b(?:of|in|by|the|for|on|to|and|per|or|number)\b/i.test(target))
    return result
  if (!m[0].toLowerCase().includes(query.target.toLowerCase())) return result
  const op = {
    average: 'mean',
    mean: 'mean',
    sum: 'sum',
    total: 'sum',
    maximum: 'max',
    minimum: 'min',
    highest: 'max',
    lowest: 'min',
  }[m[1].toLowerCase()]
  return { ...result, target, op }
}
