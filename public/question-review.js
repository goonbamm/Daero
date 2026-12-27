// Compare a small set of predicted field names within this recording.
// No transcript blending. Accept one changed label if a prior non-streaming
// hypothesis agrees and the operations and all other labels are identical.
export function fieldNames(proposal) {
  return proposal.features.join('|').replaceAll('_', '').toLowerCase()
}

// In a generated comparison the sort and readouts can change independently
// of the fields, writes, action guards and reduction. Keep identifier
// spelling exact, including spaces represented by underscores.
export function observationBody(source) {
  return source
    .slice(source.indexOf('\n'))
    .split('\n')
    .filter((s) => !/^(?:let _(?:ranked|sorted) |show |table )/.test(s))
    .join('\n')
}

export function directionOnly(before, after) {
  if (!before?.features.includes('groupBy') || !after?.features.includes('groupBy')) return false
  return (
    before.features.at(-1) === 'both' &&
    ['low', 'high'].includes(after.features.at(-1)) &&
    observationBody(before.source) === observationBody(after.source)
  )
}
export function preferReview(a, b, observed) {
  if (!a?.features.includes('groupBy') || !b?.features.includes('groupBy')) return false
  const first = fieldNames(a)
  const second = fieldNames(b)
  // A clipped primary may still have all fields. A complete review can
  // supply the direction only with exactly matching fields and operators.
  if (first.endsWith('|both') && /\|(low|high)$/.test(second))
    return first.slice(0, -4) === second.slice(0, second.lastIndexOf('|') + 1)
  if (observed.has(first) || !observed.has(second)) return false
  const items = second.split('|')
  const before = first.split('|')
  if (items.length !== before.length) return false
  const changed = items.filter((s, i) => s !== before[i])
  if (changed.length !== 1 || !changed[0].includes(':')) return false
  return items.every((s, i) => s.split(':')[0] === before[i].split(':')[0])
}
