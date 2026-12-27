// Keep failures in endpoint distributions. Report time to a working app
// separately, conditional on passing the functional test. All units are ms.
const fixed = (x) => (x == null ? null : +x.toFixed(1))
export function distribution(observations) {
  const a = observations.filter(Number.isFinite).sort((x, y) => x - y)
  const n = a.length
  if (!n) return { n, p50: null, p95: null }
  return {
    n,
    p50: fixed((a[Math.floor((n - 1) / 2)] + a[Math.floor(n / 2)]) / 2),
    p95: fixed(a[Math.ceil(n * 0.95) - 1]),
  }
}

export function stage(row) {
  if (row.route === 'local') return 'local'
  return row.formula ? (row.text ? 'retry' : 'formula') : 'full'
}

export function interactive(rows) {
  const passing = rows.filter((r) => r.ui.passed)
  return {
    n: rows.length,
    passed: passing.length,
    vm: rows.filter((r) => r.vm).length,
    first: distribution(rows.map((r) => r.ui.first)),
    done: distribution(rows.map((r) => r.ui.done)),
    painted: distribution(rows.map((r) => r.ui.painted)),
    verified: distribution(passing.map((r) => r.ui.finished)),
    within100: passing.filter((r) => r.ui.finished <= 100).length,
    within250: passing.filter((r) => r.ui.finished <= 250).length,
  }
}

// A conservative baseline for speech ends. The OS callback can arrive after
// the duration of the decoded, trimmed recording. Use the earlier timestamp.
export const end = (row) => Math.min(row.duration, row.ended)
export const relative = (row) => (row.passed ? fixed(row.finished - end(row)) : null)

export function spoken(rows) {
  const solved = rows.filter((r) => r.passed)
  return {
    n: rows.length,
    passed: solved.length,
    byEnd: solved.filter((r) => relative(r) <= 0).length,
    within250: solved.filter((r) => relative(r) <= 250).length,
    within500: solved.filter((r) => relative(r) <= 500).length,
    within1000: solved.filter((r) => relative(r) <= 1000).length,
    byFinal: solved.filter((r) => r.finished <= r.final).length,
    verified: distribution(solved.map(relative)),
    final: distribution(rows.map((r) => r.final - end(r))),
    duration: distribution(rows.map((r) => r.duration)),
    lost: rows.filter((r) => r.lost).length,
    wrong: rows.filter((r) => r.wrong).length,
    reviews: rows.filter((r) => r.review?.[3]).length,
  }
}

// Measure a retained write independently of the requested sort. Both
// extremes may be visible while the speaker is deciding what to ask.
export function entryTime(row) {
  return row.entry == null ? null : fixed(row.entry - end(row))
}
export function entries(rows) {
  const accepted = rows.filter((r) => Number.isFinite(r.entry))
  return {
    n: rows.length,
    kept: accepted.length,
    byEnd: accepted.filter((r) => entryTime(r) <= 0).length,
    byEndAndPassed: accepted.filter((r) => r.passed && entryTime(r) <= 0).length,
    within500: accepted.filter((r) => entryTime(r) <= 500).length,
    when: distribution(accepted.map(entryTime)),
  }
}
