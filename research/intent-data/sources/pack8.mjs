import {
  c,
  update,
  append,
  table,
  show,
  list,
  per,
  where,
  over,
  times,
  minus,
  plus,
  choose,
  sum,
} from './trees.mjs'
const z = c(0),
  one = c(1),
  hundred = c(100)
const count = (r) => ['count', r]
const both = ['mirror', '$', 0, 1, 2, 3]
const win = choose(['gt', 2, 3], hundred, z)
const members = ['explode', '$', 0, 1]
const time = ['joinSum', members, '$', 0, 2]
const all = ['gSum', time, members, time]
const tally = ['gCount', members, members]
const done = choose(2, one, z)
const hours = ['ge', 1, c(120)]
const arrived = ['minutes', 2]
const bus = ['align', ['minutes', 1], arrived, 3]
const end = plus(['minutes', 1], plus(2, 3))
const free = ['floor', over(1, c(3))]
const total = ['gSum', '$', 0, 1]
const kept = choose(2, 1, z)
const purchases = ['gSum', '$', 0, 1, kept]
const gap = ['abs', minus(1, 2)]
const trips = ['gSum', '$', 0, 1, 2]
const valid = where(2)
const cost = plus(times(1, 2), 3)
const money = ['gSum', '$', 0, 1, cost]
const shared = choose(2, 1, z)
const group = ['gSum', '$', 0, 1, shared]
const balance = where(['gt', shared, z], group)
const unpaid = choose(2, z, one)
const bills = ['gSum', '$', 0, unpaid, done]
const scores = ['gSum', '$', 1, 2]
const current = (x) => update(table(x))
export default {
  T113: [both, where(['ne', 2, 3], both)].map((rows) => append(per('gMean', win, rows))),
  T114: [
    [all, time],
    [tally, tally],
  ].map(([r, x]) => update(list(['top', r, x], members))),
  T115: [
    append(list(where(['and', hours, ['gt', done, z]], ['gSum', '$', 0, 1, done]))),
    append(list(where(hours, ['gSum', valid, 0, 1]))),
  ],
  T116: [minus(bus, arrived), ['clock', bus]].map(current),
  T117: [current(['clock', end]), update(list(where(['ge', end, c(1440)])))],
  T118: [free, minus(1, free)].map((x) => current(times(x, 2))),
  T119: [
    times(c(10), plus(1, ['max', z, minus(1, hundred)])),
    times(1, choose(['gt', 1, hundred], c(20), c(10))),
  ].map((x) => append(table(x, total))),
  T120: [
    append(table(over(times(hundred, kept), 1), purchases)),
    append(per('gMean', choose(2, hundred, z))),
  ],
  T121: [gap, over(gap, 1)].map((x) => update(list(['bottom', '$', x]))),
  T122: [over(1, 2), over(times(hundred, 2), 1)].map((x) => append(table(x, trips))),
  T123: [valid, ['gCount', valid, 1]].map((r) => append(show(count(r)))),
  T124: [cost, over(cost, 1)].map((x) => append(table(x, money))),
  T125: [
    append(list(['top', ['gSum', valid, 0, 1], 1])),
    append(list(['top', balance, over(shared, 1)])),
  ],
  T126: ['gLow', 'gMean'].map((op) => {
    const r = [op, '$', 0, 2]
    return append(table(minus(2, ['low', r, 2]), r))
  }),
  T127: [
    ['gt', unpaid, z],
    ['eq', done, z],
  ].map((pred) => append(table(unpaid, where(pred, bills)))),
  T128: [['top', scores, 2], where(['gt', times(2, c(2)), sum(2, scores)], scores)].map((r) =>
    update(list(r, 1))
  ),
}
