import { c, append, update, table, list, show, per, where, minus, over, choose } from './trees.mjs'
const rank = (rows, ...by) => ['rank', rows, ...by]
const place = (r) => table(r, r)
const fresh = ['not', 2]
const shortlisted = (rows) => {
  const r = rank(rows, 1)
  return where(['le', r, c(2)], r)
}
const both = ['mirror', '$', 0, 1, 2, 3]
const victory = ['gt', 2, 3]
const difference = minus(2, 3)
const points = ['gMean', both, 0, difference]
const result = (metric) => {
  const g = ['gSum', both, 0, metric]
  return list(['top', g, metric])
}
const spread = (rows = '$', members = 1) => ['explode', rows, 0, members]
const freq = (entries, key = entries) => ['gCount', entries, key]
const tally = (xs) => {
  const n = freq(xs)
  return table(n, n, xs)
}
const tags = spread()
const counts = freq(tags)
const credit = ['joinSum', tags, '$', 0, 2]
const number = freq(tags, 0)
const share = ['joinSum', credit, number, 0, number]
const allVisits = freq('$', 0)
const allStops = freq('$', 1)
const missing = (rows) => ['missing', allVisits, allStops, rows, 0, 1]
const complete = (rows) => {
  const diff = missing(rows)
  return where(['not', ['filled', diff]], diff)
}
const assigned = freq(spread('$', 2), 0)
const votes = freq(spread(where(2)))
export default {
  T081: [rank('$', 1, 2), rank('$', 1)].map((r) => update(place(r))),
  T082: [where(fresh, shortlisted('$')), shortlisted(where(fresh))].map((r) => update(list(r))),
  T083: ['gHigh', 'gMean'].map((op) => append(place(rank([op, '$', 0, 1], 1)))),
  T084: [
    update(table(rank('$', 1), where(fresh, rank('$', 1)))),
    update(place(rank(where(fresh), 1))),
  ],
  T085: [2, difference].map((x) => append(per('gSum', x, both))),
  T086: [c(1), c(0)].map((draw) => append(per('gSum', ['case', 2, 3, c(3), draw, c(0)], both))),
  T087: [
    append(per('gMean', ['abs', difference], both)),
    append(table(['abs', difference], points)),
  ],
  T088: [choose(victory, c(1), c(0)), 2].map((x) => append(result(x))),
  T089: [update(tally(tags)), append(tally(tags))],
  T090: [spread(where(2)), tags].map((xs) => update(tally(xs))),
  T091: ['top', 'bottom'].map((op) => update(list([op, counts, counts], tags))),
  T092: [
    update(per('gSum', over(credit, share), share, tags)),
    update(per('gSum', credit, credit, tags)),
  ],
  T093: [complete('$'), where(['filled', missing('$')], missing('$'))].map((r) => append(list(r))),
  T094: [where(2), '$'].map((storage) => append(show(['count', complete(storage)]))),
  T095: ['eq', 'gt'].map((op) => update(list(where([op, assigned, c(1)], assigned)))),
  T096: ['ge', 'eq'].map((op, i) =>
    update(show(['count', where([op, votes, c(i === 0 ? 2 : 1)], votes)]))
  ),
}
