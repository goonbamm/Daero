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
} from './trees.mjs'
const difference = minus(1, 0)
const cups = ['floor', over(1, c(8))]
const billable = ['max', c(0), minus(1, c(30))]
const finish = plus(['minutes', 1], 2)
export default {
  D25: [difference, ['abs', difference]].map((x) => append(show(['mean', '$', x]))),
  D26: ['gMean', 'gHigh'].map((op) => append(list(['top', [op, '$', 0, 1], 1]))),
  D27: ['gLow', 'gMean'].map((op) => {
    const joined = ['joinSum', ['gHigh', '$', 0, 1], [op, '$', 0, 1], 0, 1]
    return append(table(minus(1, joined), joined))
  }),
  D28: [append(per('gMean', 1, where(['not', 2]))), append(per('gMean', choose(2, c(0), 1)))],
  D29: [cups, minus(1, times(cups, c(8)))].map((x) => append(table(x, ['gSum', '$', 0, 1]))),
  D30: [append(per('gSum', billable)), append(table(billable, ['gSum', '$', 0, 1]))],
  D31: [finish, plus(finish, c(5))].map((x) => update(table(['clock', x]))),
  D32: [c(0), over(1, c(2))].map((x) => append(per('gSum', choose(2, x, 1)))),
}
