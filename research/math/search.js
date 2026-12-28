import { operations, reverse } from './tree.js'

// Keep several competing interpretations for review. DMath training answers
// are usually positive integers. Only use this as a soft prior at prediction
// time. Once the app is made, edits are evaluated without the prior.
function apply(op, x, y) {
  if (op === '+') return x + y
  if (op === '-') return x - y
  if (op === '*') return x * y
  return x / y
}
const compare = (a, b) => b.score - a.score || a.id - b.id
export function candidates(values, scores, { width = 8, negative = 4, fraction = 4 } = {}) {
  const n = values.length
  if (n < 2 || n > 6 || !Number.isInteger(width) || width < 1 || width > 64)
    throw new RangeError('Invalid beam')
  const size = 1 << n
  const chart = Array.from({ length: size }, () => [])
  const place = []
  let unit = 1
  // A base-six digit for each unordered pair is a canonical identifier
  // for the join labels. At most 15 digits, well within exact JS integers.
  for (let i = 0; i < n; i++) {
    chart[1 << i].push({ score: 0, id: 0, state: 0, value: values[i], program: [i] })
    for (let j = i + 1; j < n; j++) {
      place[i * n + j] = place[j * n + i] = unit
      unit *= 6
    }
  }
  for (let mask = 3; mask < size; mask++) {
    if (!(mask & (mask - 1))) continue
    const cell = new Map()
    const cost = new Float64Array(6),
      code = new Float64Array(6)
    for (let a = (mask - 1) & mask; a; a = (a - 1) & mask) {
      const b = mask ^ a
      if (a > b) continue
      cost.fill(0)
      code.fill(0)
      for (let i = 0; i < n; i++)
        if (a & (1 << i))
          for (let j = 0; j < n; j++)
            if (b & (1 << j)) {
              const ij = i * n + j
              for (let t = 0; t < 6; t++) {
                cost[t] += scores[ij][t]
                code[t] += place[ij] * (i < j ? t : reverse[t])
              }
            }
      for (const first of chart[a])
        for (const second of chart[b])
          for (let t = 0; t < 6; t++) {
            const family = t < 3 ? 1 : 2
            if (first.state === family || second.state === family) continue
            const left = t === 2 || t === 5 ? second : first
            const right = left === first ? second : first
            const value = apply(operations[t], left.value, right.value)
            if (!Number.isFinite(value) || Math.abs(value) > 1e12) continue
            const score =
              left.score +
              right.score +
              cost[t] -
              (value <= 0 ? negative : 0) -
              (Math.abs(value - Math.round(value)) > 1e-9 ? fraction : 0)
            const id = first.id + second.id + code[t]
            const prior = cell.get(id)
            if (prior && prior.score >= score - 1e-9) continue
            cell.set(id, {
              id,
              score,
              value,
              state: t % 3 === 0 ? 0 : family,
              program: [...left.program, ...right.program, operations[t]],
            })
          }
    }
    chart[mask] = [...cell.values()].sort(compare).slice(0, width)
  }
  return chart.at(-1)
}
