import {
  c,
  append,
  update,
  table,
  list,
  show,
  per,
  sum,
  where,
  delta,
  plus,
  minus,
  times,
  over,
  choose,
} from './trees.mjs'
const span = delta(2, 1)
const days = plus(span, c(1))
const weekdays = ['weekdays', 1, 2]
// Materialize days once per unique key to stay under the VM expression limit.
const byHall = ['joinSum', '$', '$', 0, days]
const enough = ['ge', 1, c(5000)]
const price = times(1, 2)
const net = minus(1, 2)
const small = ['le', 1, c(30)]
const includes = ['gt', 1, c(5)]
const short = ['lt', 2, 1]
export default {
  D09: [days, span].map((x) => update(table(x))),
  D10: [minus(2, c(1)), 2].map((n) => update(table(['shift', 1, n]))),
  D11: ['mean', 'sum'].map((op) => append(show([op, '$', ['elapsed', 1, 2]]))),
  D12: [update(table(weekdays)), update(table(minus(byHall, weekdays), byHall))],
  D13: [net, plus(1, 2)].map((x) => append(per('gSum', x))),
  D14: [
    append(per('gSum', 1, where(enough))),
    append(table(1, where(enough, ['gSum', '$', 0, 1]))),
  ],
  D15: [
    append(show(sum(price, where(['not', 3])))),
    append(show(sum(choose(3, minus(c(0), price), price)))),
  ],
  D16: [['not', 2], 2].map((x) => update(list(where(['and', 1, x])))),
  D17: [['mean', '$', over(2, 1)], over(sum(2), sum(1))].map((x) => update(show(times(c(100), x)))),
  D18: [net, ['max', net, c(0)]].map((x) => append(table(x, ['gSum', '$', 0, net]))),
  D19: ['floor', 'ceil'].map((op) => update(table([op, over(1, c(10))]))),
  D20: ['top', 'bottom'].map((op) => append(list([op, '$', ['day', 1]]))),
  D21: [['count', where(includes)], sum(1, where(includes))].map((x) => append(show(x))),
  D22: [update(list(['top', where(small), 2])), update(list(where(small, ['top', '$', 2])))],
  D23: ['or', 'and'].map((op) => update(list(where([op, ['gt', 1, c(7)], ['gt', 2, c(55)]])))),
  D24: [c(1), net].map((x) => append(per('gSum', choose(short, x, c(0))))),
}
