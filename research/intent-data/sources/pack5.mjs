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
const z = c(0)
const fee = choose(['and', 1, ['not', 2]], c(500), z)
const balance = choose(3, 2, minus(z, 2))
const temperature = ['gSum', '$', 1, balance]
const minute = (x) => ['minutes', x]
const overlap = minus(['min', minute(2), minute(4)], ['max', minute(1), minute(3)])
const needed = plus(2, 3)
const widths = ['ge', 1, plus(needed, 4)]
const loaned = minus(1, 2)
const due = where(['gt', loaned, z], ['gSum', '$', 0, loaned])
const weight = over(times(1, 3), 2)
const ratio = over(times(c(60), 2), 1)
const unswept = where(['and', ['not', 2], 3])
const spare = minus(minus(['elapsed', 1, 2], times(3, c(2))), 4)
const last = plus(1, times(2, minus(3, c(1))))
const oldest = ['bottom', '$', ['day', 3]]
const same = ['eq', 1, 2]
const wake = plus(minute(1), 2)
const current = (x) => update(table(x))
const filter = (x) => update(list(where(x)))
export default {
  T065: ['gSum', 'gHigh'].map((op) => append(per(op, fee))),
  T066: [balance, ['abs', balance]].map((x) => update(table(x, temperature, 1))),
  T067: [overlap, plus(['elapsed', 1, 2], ['elapsed', 3, 4])].map(current),
  T068: [widths, ['and', ['ge', 1, needed], ['not', widths]]].map(filter),
  T069: [['count', due], sum(loaned, due)].map((x) => append(show(x))),
  T070: [weight, minus(weight, 1)].map(current),
  T071: [append(table(ratio, ['gSum', '$', 0, 1, 2])), append(per('gMean', ratio))],
  T072: ['bottom', 'top'].map((op) => update(list([op, unswept, minute(1)]))),
  T073: [current(['max', z, spare]), filter(['ge', spare, c(60)])],
  T074: [last, over(times(plus(1, last), 3), c(2))].map(current),
  T075: [update(show(sum(2, oldest))), update(per('gSum', 2, oldest, 1))],
  T076: [2, plus(2, 3)].map((days) => current(['shift', 1, minus(z, days)])),
  T077: [1, 2].map(current),
  T078: ['eq', 'ne'].map((op) => filter(['and', same, [op, 3, 4]])),
  T079: [wake, plus(wake, c(30))].map((x) => filter(['ge', minute(3), x])),
  T080: [1, 2].map((x) => update(table(x, where(['not', 3])))),
}
