// Research-only scripted operations. The application receives no oracle.
import { clean, insist } from './exercise.js'

const matches = (a, b) => Number.isFinite(a) && Math.abs(a - b) < 0.0051

function unique(d, type, predicate) {
  const k = d.fields(type).filter((i) => predicate(clean(d.view().fields[i][0])))
  insist(k.length === 1, 'Missing or ambiguous control')
  return k[0]
}

const numeric = (s) => (clean(s) === '' ? NaN : Number(clean(s)))

function measured(t, d) {
  const input = (predicate) => unique(d, 'number|range', predicate)
  const a = input((s) => s.endsWith(t.unit) && !/(소요|기간|시간|주기)/.test(s))
  const b = input((s) => /기준|주기|단위|표본|측정|관찰|시료/.test(s) && s.endsWith('분'))
  const c = input(
    (s) =>
      !/기준|주기|단위|표본|측정|관찰|시료/.test(s) &&
      (t.hours ? /(?:시간|시|h)$/i.test(s) : s.endsWith('분'))
  )
  insist(new Set([a, b, c]).size === 3, 'Roles share one control')
  const result = (qty, period, extent) => {
    const total = (qty * extent * (t.hours ? 60 : 1)) / period
    const answer = t.whole ? Math.floor(total) : total
    const outputs = d.view().outputs.filter(([label]) => clean(label).endsWith(t.unit))
    insist(
      outputs.length === 1 && matches(numeric(outputs[0][1]), answer),
      'Wrong unit or calculated amount'
    )
  }
  for (const [i, n] of [
    [a, t.amount],
    [b, t.period],
    [c, t.extent],
  ])
    insist(Number(d.view().fields[i][2]) === n, 'Wrong original measurement')
  result(t.amount, t.period, t.extent)
  d.set(a, 17)
  result(17, t.period, t.extent)
  d.set(b, 13)
  result(17, 13, t.extent)
  d.set(c, 5)
  result(17, 13, 5)
}

function comparison(t, d) {
  const label = (s) => (x) => x.includes(clean(s))
  const key = unique(d, 'text', label(t.key))
  const total = unique(d, 'number|range', label(t.base))
  const part = unique(d, 'number|range', label(t.part))
  insist(total !== part, 'Missing one measure')
  const add = (name, n, k) => {
    d.set(key, name)
    d.set(total, n)
    d.set(part, k)
    d.save()
  }
  const a = '서라',
    b = '동루'
  const percent = t.mode === 'proportion'
  function expect(left, right) {
    const answers = [
      [a, left],
      [b, right],
    ].sort((x, y) => (x[1] - y[1]) * (t.high ? -1 : 1))
    insist(
      d.view().groups.some((table) => {
        if (table.rows.length !== 2) return false
        const i = table.labels.findIndex((l) =>
          (percent ? /비율|률|율|%|퍼센트/ : /비율|나눈|비교값|단위당|당값|비례/).test(clean(l))
        )
        return (
          i >= 0 &&
          answers.every(([key, value], j) => {
            const row = table.rows[j]
            return row.includes(key) && matches(numeric(String(row[i]).replace('%', '')), value)
          })
        )
      }),
      'Wrong aggregate, key, ranking or numeric result'
    )
  }
  // A few large and small batches reverse the answer twice. Averaging
  // individual ratios would instead keep the same winner after row 3.
  if (percent) {
    add(a, 2, 2)
    add(b, 10, 3)
    expect(100, 30)
    add(a, 18, 0)
    expect(10, 30)
    add(a, 20, 20)
    expect(55, 30)
  } else {
    add(a, 1, 20)
    add(b, 2, 12)
    expect(20, 6)
    add(a, 9, 18)
    expect(3.8, 6)
    add(a, 2, 58)
    expect(8, 6)
  }
}

export function ratios(task, d) {
  if (task.mode === 'measured') return measured(task, d)
  insist(['aggregate', 'proportion'].includes(task.mode), 'Unknown calculation')
  return comparison(task, d)
}
