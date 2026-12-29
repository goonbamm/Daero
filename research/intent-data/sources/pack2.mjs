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
} from './trees.mjs'
const current = (x) => update(table(x))
const filter = (x) => update(list(where(x)))
const count = (x) => update(show(['count', where(x)]))
const clock = (i) => ['minutes', i]
const not = (x) => ['not', x]
const positive = (x) => ['max', c(0), x]
const age = delta(2, 1)
const length = ['elapsed', 1, 2]
const marked = (x) => update(per('gSum', choose(x, c(1), c(0)), '$', 1))
const short = over(positive(minus(length, c(30))), c(10))
const full = ['floor', over(1, 2)]
const frequency = over(1, 2)
const enough = ['ge', minus(clock(4), clock(3)), c(10)]
const seconds = times(length, c(60))
export default {
  T017: ['ge', 'lt'].map((op) => filter([op, age, c(5)])),
  T018: [['and', 2, not(3)], not(3)].map(marked),
  T019: [
    ['and', 1, not(2)],
    ['and', not(1), 2],
  ].map(filter),
  T020: [plus(1, 2), 2].map((x) => filter(['lt', x, 3])),
  T021: [minus(2, c(1)), 2].map((x) => current(['shift', 1, times(x, c(14))])),
  T022: ['ceil', 'floor'].map((op) => current(times(c(500), [op, short]))),
  T023: [full, positive(minus(full, c(3)))].map(current),
  T024: ['gt', 'eq'].map((op) => filter(['and', [op, 2, 1], not(3)])),
  T025: [minus(length, 3), length].map((x) => filter(['ge', x, c(20)])),
  T026: [frequency, ['ceil', frequency]].map(current),
  T027: [
    ['or', ['eq', age, c(1)], ['eq', age, c(7)]],
    ['and', ['ge', age, c(1)], ['le', age, c(7)]],
  ].map(filter),
  T028: [plus(2, 3), 2].map((delay) => current(['clock', minus(plus(clock(1), c(1440)), delay)])),
  T029: [not(2), 2].map((x) => marked(['and', x, not(3)])),
  T030: [['and', ['le', 1, 2], enough], enough].map(filter),
  T031: [['and', not(1), not(2)], not(2)].map(count),
  T032: [seconds, positive(minus(seconds, c(10)))].map(current),
}
