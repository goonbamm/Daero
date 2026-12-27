// Compare a small set of predicted field names within this recording.
// No transcript blending. Accept one changed label if a prior non-streaming
// hypothesis agrees and the operations and all other labels are identical.
export function fieldNames(proposal) {
  return proposal.features.join('|').replaceAll('_', '').toLowerCase()
}
export function preferReview(a, b, observed) {
  if (!a?.features.includes('groupBy') || !b?.features.includes('groupBy')) return false
  const first = fieldNames(a)
  const second = fieldNames(b)
  if (observed.has(first) || !observed.has(second)) return false
  const items = second.split('|')
  const before = first.split('|')
  if (items.length !== before.length) return false
  const changed = items.filter((s, i) => s !== before[i])
  if (changed.length !== 1 || !changed[0].includes(':')) return false
  return items.every((s, i) => s.split(':')[0] === before[i].split(':')[0])
}
