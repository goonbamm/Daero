import { isDeepStrictEqual as same } from 'node:util'
import { createSession, valid } from '../public/index.js'

export const policies = ['final', 'eager', 'confirmed', 'guarded']

export function replay({ events, target, initial = [], speechEnd }, policy) {
  if (
    !valid(initial) ||
    (target !== null && !valid(target)) ||
    !events?.length ||
    !Number.isFinite(speechEnd) ||
    speechEnd <= 0
  )
    throw new Error('Invalid trace')
  const session = createSession({ initial, policy })
  const turn = session.begin()
  const contains = (list, spec) => list.some((s) => same(s, spec))
  const firstChange = target?.find((spec) => !contains(initial, spec))
  const retained = target?.filter((spec) => contains(initial, spec)) || []
  const end = events.at(-1)[0]
  let stable = null
  let wrongMs = 0
  let revisions = 0
  let last = initial

  events.forEach(([at, text], i) => {
    if (!Number.isSafeInteger(at) || at < 0 || (i > 0 && at <= events[i - 1][0])) {
      throw new Error('Trace times must increase')
    }
    const final = i === events.length - 1
    const { visible } = final ? turn.commit(text) : turn.preview(text)
    const candidate = !same(visible, initial)
    // A correct subset of the requested app can already be useful. Dropping
    // a retained tool or showing a wrong value is charged until the next event.
    const wrong =
      candidate &&
      (target === null ||
        visible.some((s) => !contains(target, s)) ||
        retained.some((s) => !contains(visible, s)))
    if (!final && wrong) wrongMs += events[i + 1][0] - at
    if (!same(last, initial) && last.some((s) => !contains(visible, s))) revisions++
    const actionable =
      target && !wrong && (firstChange ? contains(visible, firstChange) : same(visible, target))
    if (!actionable) stable = null
    else if (stable === null) stable = at
    last = visible
  })
  const { phase, visible } = session.state
  const match =
    target === null ? phase === 'unrecognized' : phase === 'committed' && same(visible, target)
  const timed = match && target !== null && !same(initial, target) && stable !== null
  return {
    match,
    negative: target === null,
    abstained: phase === 'unrecognized',
    leadMs: timed ? end - stable : null,
    relativeMs: timed ? stable - speechEnd : null,
    wrongMs,
    revisions,
  }
}

export function median(array) {
  const sorted = array.filter((n) => n !== null).sort((a, b) => a - b)
  if (!sorted.length) return null
  const i = Math.floor(sorted.length / 2)
  return sorted.length % 2 ? sorted[i] : (sorted[i - 1] + sorted[i]) / 2
}

export function summarize(rows) {
  const matched = rows.filter((r) => r.leadMs !== null)
  return {
    cases: rows.length,
    exact: rows.filter((r) => r.match).length,
    positive: rows.filter((r) => !r.negative).length,
    solved: matched.length,
    wrongFinal: rows.filter((r) => !r.negative && !r.match && !r.abstained).length,
    declined: rows.filter((r) => !r.negative && r.abstained).length,
    negativeFalseAccepts: rows.filter((r) => r.negative && !r.match).length,
    beforeSpeechEnd: matched.filter((r) => r.relativeMs < 0).length,
    beforeFinal: matched.filter((r) => r.leadMs > 0).length,
    medianLeadMs: median(matched.map((r) => r.leadMs)),
    medianRelativeMs: median(matched.map((r) => r.relativeMs)),
    wrongCases: rows.filter((r) => r.wrongMs > 0).length,
    wrongMs: rows.reduce((n, r) => n + r.wrongMs, 0),
    revisions: rows.reduce((n, r) => n + r.revisions, 0),
  }
}
