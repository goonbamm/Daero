// Additional, negative-only review. Apply the same check to all versions.
// The original behavior probe allowed free text dates. For every accepted
// ISO value check the *role* of its actual control too. A date inside a
// generic memo or a name field is not a date input.
export function misplacedTime(log) {
  const trace = log.probes?.at(-1)?.trace
  if (!trace) return null
  let state = trace[0]
  for (const [[op, i, val], after] of trace.slice(1)) {
    if (op === 'set' && typeof val === 'string') {
      const [label, type] = state.fields[i]
      if (
        /^\d{4}-\d{2}-\d{2}$/.test(val) &&
        type !== 'date' &&
        !/날짜|일자|기한|마감|날$|만료|기준일|목표일|기록일|예정일|방문일|사용일|시작일|종료일|작성일|예약일|측정일|등록일|출석일|납부일|오늘|date/i.test(
          label
        )
      )
        return { label, type, expected: 'date' }
      if (
        /^\d{2}:\d{2}$/.test(val) &&
        type !== 'time' &&
        !/시각|시간|몇시|시작|종료|time/i.test(label)
      )
        return { label, type, expected: 'time' }
    }
    state = after
  }
  return null
}
