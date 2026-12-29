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
  delta,
  sum,
} from './trees.mjs'
const current = (x) => update(table(x))
const group = (x) => append(per('gSum', x))
const minutes = ['elapsed', 1, 2]
const vouchers = (x) => ['floor', over(x, c(30000))]
const admitted = minus(1, 2)
const discount = times(1, c(60))
const points = over(times(2, c(4)), c(100))
const width = times(2, 3)
const liters = over(times(1, 2), c(60))
const diameter = over(2, 1)
const batter = times(3, times(diameter, diameter))
const servings = over(times(plus(times(c(10), 1), 2), 3), c(10))
const bunches = ['ceil', over(['max', c(0), admitted], 3)]
const purchase = times(bunches, 3)
const used = minus(1, times(['floor', over(1, 2)], 2))
const burgers = minus(['floor', over(1, 2)], 3)
export default {
  T033: [over(times(1, c(60000)), sum(1)), over(c(60000), ['count', '$'])].map(current),
  T034: [times(minutes, c(200)), times(['ceil', over(minutes, c(30))], c(6000))].map((x) =>
    current(over(x, 3))
  ),
  T035: [group(vouchers(admitted)), append(table(vouchers(admitted), ['gSum', '$', 0, admitted]))],
  T036: ['gt', 'lt'].map((op) => update(list(where([op, discount, points])))),
  T037: [times(2, over(minus(1, 3), 1)), 2].map(current),
  T038: [plus(width, times(minus(2, c(1)), c(2))), width].map((x) =>
    current(over(minus(1, x), c(2)))
  ),
  T039: [minus(liters, 3), liters].map(group),
  T040: [batter, over(batter, c(2))].map(current),
  T041: [plus(1, 2), 1].map((total) => current(over(times(c(100), 3), total))),
  T042: [minus(admitted, 3), admitted].map((x) => append(per('gMean', x))),
  T043: [plus(2, times(3, c(2))), times(3, c(2))].map((x) => group(times(1, x))),
  T044: [servings, ['ceil', servings]].map(current),
  T045: [purchase, minus(purchase, admitted)].map(current),
  T046: [admitted, 1].map((x) => group(over(times(x, 3), c(60)))),
  T047: [plus(used, c(1)), minus(2, used)].map(current),
  T048: [update(show(['low', '$', burgers])), update(list(['bottom', '$', burgers]))],
}
