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

// A language score can resolve one uncertain measurement label. Require
// identical keys, aggregation and direction. Alternatively, a recognizer
// may have returned only the final superlative, with no object at all.
export function preferWords(first, second, a, b) {
  if (!b?.features.includes('groupBy') || !['high', 'low'].includes(b.features.at(-1))) return false
  const trim = (s) => s.replace(/[\s.,!?]/g, '')
  const short = trim(first)
  if (!/^[가-힣]+$/.test(short) || !/^[가-힣]+$/.test(trim(second))) return false
  if (!a?.features.includes('groupBy')) {
    return (
      /^(?:가장|제일)(?:크|클|큰|길|긴|짧|적|작|많|높|낮)[가-힣]{0,5}$/.test(short) &&
      trim(second).endsWith(short)
    )
  }
  const original = fieldNames(a).split('|')
  const revised = fieldNames(b).split('|')
  if (original.length !== revised.length) return false
  let changed = 0
  for (const [i, field] of original.entries()) {
    if (field === revised[i]) continue
    const [role, name] = field.split(':')
    const [other, value] = revised[i].split(':')
    if (role !== other || role === 'key' || !name || !value) return false
    // A higher language score alone can replace the entire quantity
    // (e.g. 채값 → 색깔). Require at least the final syllable in common.
    if (name.at(-1) !== value.at(-1)) return false
    changed++
  }
  return (
    changed === 1 &&
    a.examples.length === b.examples.length &&
    !a.source.includes('\nchoice ') &&
    !b.source.includes('\nchoice ')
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

// Require a multi-syllable shared span, not a single common suffix.
function sharesPhrase(first, full) {
  if (first.length > 200 || full.length > 200) return false
  for (let i = 0; i <= first.length - 5; i++) if (full.includes(first.slice(i, i + 5))) return true
  return false
}

// A complete decoder hypothesis can restore an omitted first clause.
// Require a suffix or independent corroboration, plus a calculation with no
// grounded quantities or persistent actions. Never splice two transcripts.
export function preferCalculation(primary, alternative, before, after, corroborated = false) {
  if (!after || after.score < 0.88) return false
  const letters = (text) => text.replace(/[\s,.?!。]/g, '')
  const first = letters(primary)
  const full = letters(alternative)
  if (
    !/^[가-힣]{4,}$/.test(first) ||
    !/^[가-힣]+$/.test(full) ||
    /말고|아니|취소|대신|지워|하지마|필요없/.test(full + first) ||
    !(
      (full.length >= first.length + 4 && full.endsWith(first)) ||
      (corroborated && full.length >= first.length && sharesPhrase(first, full))
    )
  )
    return false
  if (
    before &&
    (!before.features.length ||
      before.features.some((f) => !['amount', 'write', 'note', 'duration'].includes(f)))
  )
    return false
  if (
    !after.features.some((f) =>
      /^(geometry|motion|intensity|arithmetic|batches|durations|money):/.test(f)
    )
  )
    return false
  return (
    !/^(?:state|button|text|check|choice|slider) /m.test(after.source) &&
    after.examples.length === (after.source.match(/^num /gm) ?? []).length
  )
}

// Streaming speech sometimes restarts at the interrogative immediately
// after an earlier decode produced the entire quantity relation. Retain
// a reversible preview only while the fragment is a bare question ending.
export function questionFragment(fragment, previous) {
  const s = fragment.replace(/[\s,.!?。]/g, '')
  if (!/^(?:얼마|몇|언제|어느정도)[가-힣]{0,10}$/.test(s)) return false
  if (/아니|대신|지워|말고|바꿔|취소|삭제|수정|다른|추가|하지마/.test(s)) return false
  return !!previous?.features.some((f) =>
    /^(geometry|motion|intensity|arithmetic|batches|durations|money):/.test(f)
  )
}
