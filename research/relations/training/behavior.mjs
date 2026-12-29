import assert from 'node:assert/strict'
import { createMachine } from '../../../public/program.js'

// Reference implementation uses JS collections and minutes. Neither the
// interpreter nor the lowering functions are used to calculate expectations.
function aggregate(seq, op) {
  if (op === 'count') return seq.length
  if (!seq.length) return 0
  const total = seq.reduce((a, b) => a + b, 0)
  return { sum: total, mean: total / seq.length, high: Math.max(...seq), low: Math.min(...seq) }[op]
}
function expected(f, e, rows) {
  if (f.kind === 'date')
    return rows.filter(([k, d]) => (e.comparison === 'strict' ? d < 15 : d <= 15)).map(([k]) => k)
  const t = f.threshold
  const fresh = e.identity === 'event' ? rows : [...new Map(rows)]
  let flat = fresh.map(([k, v, minutes]) => [
    k,
    f.kind === 'duration' && e.measure === 'net' ? v - minutes : v,
  ])
  function restrict(arr) {
    if (e.effect === 'cap') return arr.map(([k, n]) => [k, Math.min(t, n)])
    return arr.filter(([, n]) => (e.comparison === 'strict' ? n > t : n >= t))
  }
  if (t != null && e.attach === 'row') flat = restrict(flat)
  if (e.partition === 'global') {
    const n = aggregate(
      flat.map((x) => x[1]),
      e.reducer
    )
    return t != null && e.attach === 'reduced' ? Math.min(n, t) : n
  }
  const separated = new Map()
  for (const [k, n] of flat) {
    if (!separated.has(k)) separated.set(k, [])
    separated.get(k).push(n)
  }
  let sums = [...separated].map(([k, seq]) => [k, aggregate(seq, e.reducer)])
  if (t != null && e.attach === 'reduced') sums = restrict(sums)
  if (f.ranking) {
    const mark = (e.extreme === 'top' ? Math.max : Math.min)(...sums.map((x) => x[1]))
    return [sums, sums.filter(([, n]) => n === mark).map(([name]) => name)]
  }
  return sums
}

function hhmm(n) {
  return [Math.floor(n / 60) % 24, n % 60].map((k) => String(k).padStart(2, '0')).join(':')
}
function actions(f, e) {
  if (f.kind === 'date')
    return [
      ['달', 14],
      ['별', 15],
      ['해', 16],
    ]
  if (f.kind === 'duration')
    return [
      ['달', 120, 20],
      ['별', 84, 4],
      ['달', 30, 5],
      ['별', 50, 9],
    ]
  const t = f.threshold ?? 29
  // Include a tie, equality, cross-key totals and both directions of
  // replacement. Repeating the extremes must change min and max.
  return [
    ['달', t - 3],
    ['별', t - 3],
    ['달', 3],
    ['해', t],
    ['달', t + 8],
    ['별', t + 11],
    ['별', t - 1],
    ['달', t - 2],
    ['해', t + 4],
  ]
}
export function transcript(f, e, program) {
  const m = createMachine(program)
  const steps = [],
    entries = []
  const read = (kind) => m.view.find((v) => v.kind === kind && !v.interactive)?.value
  for (const [k, n, rest] of actions(f, e)) {
    const form = f.named ? { 이름: k } : {}
    if (f.kind === 'date') Object.assign(form, { 기준일: '2028-03-15', 날짜: '2028-03-' + n })
    else if (f.kind === 'duration') {
      Object.assign(form, { 시작: '23:55', 종료: hhmm(23 * 60 + 55 + n) })
      if (e.measure === 'net') form.휴식분 = rest
    } else form[f.unit] = n
    for (const [field, x] of Object.entries(form)) m.set(field, x)
    assert(m.press(e.identity === 'replace' ? '저장' : '추가'))
    entries.push([k, n, rest])
    const result =
      f.kind === 'date'
        ? read('list')
        : f.ranking
          ? [read('table'), read('list')]
          : e.partition === 'key'
            ? read('table')
            : read('show')
    assert.deepEqual(result, expected(f, e, entries))
    steps.push(result)
  }
  return steps
}
