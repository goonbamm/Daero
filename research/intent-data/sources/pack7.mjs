import {
  c,
  append,
  update,
  table,
  list,
  show,
  per,
  where,
  plus,
  minus,
  times,
  over,
  choose,
  sum,
} from './trees.mjs'
const z = c(0),
  one = c(1)
const pos = (x) => ['max', z, x]
const total = ['gSum', '$', 0, 1]
const count = (r) => ['count', r]
const report = (x) => append(show(x))
const ratio = (x, y) => over(times(c(100), x), y)
const popular = ['gCount', '$', 1]
const valid = ['ge', 1, c(8)]
const light = (a, b) => ['and', [a, 1, c(3200)], [b, 1, c(5600)]]
const gap = minus(1, 2)
const okay = where(['ge', 1, 2])
const pace = over(1, 2)
const difference = choose(2, one, c(-1))
const borrowed = choose(2, one, z)
const enough = ['ge', ratio(1, 2), c(80)]
const sessions = ['gSum', '$', 0, 1, 2]
const recent = (x) => update(list(where(x)))
export default {
  T097: [
    ['mean', ['gHigh', '$', 0, 1], 1],
    ['high', ['gMean', '$', 0, 1], 1],
  ].map(report),
  T098: [sum(pos(minus(c(30), 1)), total), pos(minus(times(c(30), count(total)), sum(1)))].map(
    report
  ),
  T099: [0, 1].map((key) => report(['mean', ['gSum', '$', key, 2], 2])),
  T100: [light('ge', 'le'), light('gt', 'lt')].map(recent),
  T101: ['gHigh', 'gMean'].map((op) => append(list(['bottom', [op, '$', 0, 1], 1]))),
  T102: [
    update(list(['top', ['gSum', '$', 1, 2], 2], 1)),
    update(list(['top', popular, popular], 1)),
  ],
  T103: [sum(pos(gap)), count(where(['gt', 1, 2]))].map((x) => update(show(x))),
  T104: [append(per('gLow', plus(1, 2))), append(per('gLow', 1, where(['eq', 2, z])))],
  T105: [append(per('gMean', choose(valid, c(100), z))), append(per('gMean', 1, where(valid)))],
  T106: [gap, ratio(gap, 1)].map((x) => update(table(x, okay))),
  T107: [
    ['gSum', '$', 0, 1, 2],
    ['gHigh', '$', 0, pace],
  ].map((r) => append(list(['top', r, pace]))),
  T108: [gap, 2].map((x) => update(list(['top', '$', times(x, 3)]))),
  T109: [
    [difference, 'gt'],
    [borrowed, 'eq'],
  ].map(([x, op]) => append(list(where([op, x, z], ['gSum', '$', 0, x])))),
  T110: [['and', enough, ['lt', 1, 2]], enough].map(recent),
  T111: [1, ['min', 1, 2]].map((x) => update(show(ratio(sum(x), sum(2))))),
  T112: ['and', 'or'].map((op) =>
    report(count(where([op, ['ge', 1, c(90)], ['le', 2, c(2)]], sessions)))
  ),
}
