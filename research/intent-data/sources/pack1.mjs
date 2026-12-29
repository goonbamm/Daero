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
const gap = minus(1, 2)
const excess = minus(2, 1)
const positive = (x) => ['max', c(0), x]
const shrink = minus(c(1), over(2, c(100)))
const stock = positive(gap)
const mugs = (x) => per('gSum', times(x, c(1000)))
const fair = plus(1, 2)
const rings = ['floor', ['min', over(1, c(3)), over(2, c(2))]]
const current = (x) => update(table(x))
const combine = (x) => append(per('gSum', x))
const rooms = ['gSum', '$', 0, gap]
const time = ['elapsed', 1, 2]
export default {
  T001: [gap, excess].map((x) => current(positive(x))),
  T002: [1, choose(2, 1, c(0))].map(combine),
  T003: [sum(positive(excess)), positive(sum(excess))].map((x) => update(show(x))),
  T004: ['gSum', 'gHigh'].map((op) => append(per(op, time))),
  T005: ['and', 'or'].map((op) => update(list(where(['and', ['not', 3], [op, 1, 2]])))),
  T006: [over(1, shrink), times(1, shrink)].map(current),
  T007: [gap, over(gap, 3)].map((price) => update(list(['bottom', '$', price]))),
  T008: [
    append(table(positive(minus(c(25), gap)), rooms)),
    append(list(where(['gt', gap, c(25)], rooms))),
  ],
  T009: [fair, plus(fair, 3)].map(combine),
  T010: [delta(2, 1), ['day', 2]].map((x) => update(list(['bottom', '$', x]))),
  T011: ['ceil', 'floor'].map((op) => current([op, over(stock, 3)])),
  T012: [gap, fair].map((x) => append(mugs(x))),
  T013: [stock, over(stock, c(2))].map(current),
  T014: ['bottom', 'top'].map((op) => update(list([op, where(2), 1]))),
  T015: [plus(1, times(2, c(6))), fair].map(combine),
  T016: [rings, minus(1, times(rings, c(3)))].map(current),
}
