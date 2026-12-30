import { read, countFields } from './read.mjs'
import { render } from './render.mjs'

function propose(p, hints) {
  const alternatives = []
  function offer(cost, patch) {
    if (Object.keys(patch).some((k) => patch[k] !== p[k])) alternatives.push({ cost, patch })
  }
  const { fields, key, n, dates, times, flags, rank, output, reduction, grouped, write } = p
  const ops = hints.ops ?? {}
  if (fields.length && fields.length <= 6) {
    const dates = countFields(fields, 'date') - Number(key === 'date')
    const times = countFields(fields, 'time')
    const flags = countFields(fields, 'check')
    const n = countFields(fields, 'num')
    const texts = countFields(fields, 'text')
    const schema = {
      key: key === 'date' ? 'date' : texts ? 'text' : null,
      dates,
      times,
      flags,
      n,
      category: texts === 2 && !p.split && !p.twin,
    }
    if (dates >= 0 && dates <= 2 && times <= 2 && texts <= 2 && (!key || schema.key))
      offer(0.2, schema)
  }
  if (hints.output) offer(0.2, { output: hints.output })
  if (hints.write && key) offer(p.explicitWrite ? 0.28 : 0.1, { write: hints.write })
  if (key) offer(p.explicitWrite ? 0.29 : 0.12, { write: write === 'append' ? 'upsert' : 'append' })
  if (!key) offer(0.22, { key: 'text' })
  if (key && write === 'append' && !p.rank && !p.range && !p.split && !p.twin) {
    offer(0.15, { grouped: !grouped, output: grouped ? 'show' : 'table' })
  }
  if (rank) {
    offer(0.13, { grouped: !grouped })
    offer(0.29, { rank: rank === 'top' ? 'bottom' : 'top' })
    if (p.threshold) offer(0.1, { postRank: !p.postRank })
  }
  if (p.threshold) {
    offer(0.17, { cmp: { lt: 'le', le: 'lt', gt: 'ge', ge: 'gt' }[p.cmp] })
    if (n >= 2) offer(0.18, { either: !p.either })
    if (p.values.length === 2 && p.between) offer(0.21, { between: false, n: 2 })
    if (grouped) offer(0.16, { after: !p.after })
  }
  if (p.transform) offer(0.16, { after: !p.after })
  if (p.ratio) offer(0.12, { weighted: !p.weighted })
  if (p.compared) offer(0.14, { retainZeros: !p.retainZeros })
  if (dates === 2) offer(0.18, { inclusive: !p.inclusive })
  if (dates === 1 && n) offer(0.2, { shiftFirst: !p.shiftFirst })
  if (flags) {
    if (flags >= 2) {
      offer(0.13, { logic: p.logic === 'and' ? 'or' : 'and' })
      for (const invert of ['first', 'last', 'all', 'none']) offer(0.19, { invert })
    } else offer(0.19, { invert: p.invert === 'last' ? 'none' : 'last' })
    if (n)
      for (const conditional of ['filter', 'zero', 'negate', 'half']) offer(0.17, { conditional })
  }
  if (n >= 2 && !p.threshold && !p.ratio) {
    for (const arithmetic of ['sub', 'add', 'mul', 'div'])
      offer(ops[arithmetic] > 0.5 ? 0.13 : 0.23, { arithmetic })
  }
  if (n && write === 'append') {
    for (const op of ['sum', 'mean', 'count', 'high', 'low']) {
      if (op === reduction) continue
      if (
        ops[grouped ? 'g' + op[0].toUpperCase() + op.slice(1) : op] > 0.2 ||
        op === 'sum' ||
        op === 'count' ||
        op === 'mean'
      )
        offer(0.24, { reduction: op })
    }
  }
  const variants = [{ cost: 0, patch: {} }, ...alternatives]
  for (const [i, a] of alternatives.entries())
    for (const b of alternatives.slice(0, i)) {
      if (Object.keys(a.patch).every((k) => !(k in b.patch)))
        variants.push({ cost: a.cost + b.cost, patch: { ...a.patch, ...b.patch } })
    }
  return variants.sort((a, b) => a.cost - b.cost)
}

export function synthesize(text, hints = {}, defer = false) {
  if (typeof text !== 'string' || !/[가-힣]/.test(text) || text.length > 512) return []
  const p = read(text, hints)
  p.weighted = p.ratio && p.weighted
  p.countFailures = p.compared && p.reduction === 'count'
  p.retainZeros = p.compared && /없으면0|없어도0|0으로/.test(p.s)
  const results = [],
    seen = new Set()
  const base =
    p.extrema ||
    p.sum ||
    p.average ||
    p.threshold ||
    p.flags ||
    p.dates ||
    p.times ||
    p.transform ||
    p.product
      ? 0.93
      : 0.7
  for (const { cost, patch } of propose(p, hints)) {
    try {
      const candidate = render({ ...p, ...patch }, defer)
      const signature = JSON.stringify(candidate.slots)
      if (seen.has(signature)) continue
      seen.add(signature)
      results.push({ ...candidate, score: Math.max(0.05, base - cost) })
      if (results.length >= 24) break
    } catch (e) {
      if (!(e instanceof SyntaxError || e instanceof RangeError)) throw e
    }
  }
  return results
}
