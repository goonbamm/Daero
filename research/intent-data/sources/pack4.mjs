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
const not = (x) => ['not', x]
const both = (a, b) => ['and', a, b]
const either = (a, b) => ['or', a, b]
const yes = (x) => choose(x, c(1), c(0))
const marked = (x, measure = c(1)) => update(per('gSum', choose(x, measure, c(0)), '$', 1))
const filter = (x) => update(list(where(x)))
const count = (x) => update(show(['count', where(x)]))
const zero = c(0)
const outstanding = minus(2, 3)
const borrowed = ['gSum', '$', 1, outstanding]
const clean = choose(3, 2, zero)
const progress = ['gSum', '$', 1, 2, clean]
const played = choose(2, zero, 1)
export default {
  T049: [both(2, not(3)), either(not(2), not(3))].map((x) => marked(x)),
  T050: [both(2, 3), either(2, 3)].map((x) => filter(both(not(1), x))),
  T051: [marked(not(3), 2), marked(not(3))],
  T052: [plus(yes(1), yes(2)), yes(either(1, 2))].map((x) =>
    update(table(['max', zero, minus(x, 3)]))
  ),
  T053: [both(['ge', 1, zero], ['le', 1, c(3)]), ['lt', 1, zero]].map((x) =>
    filter(both(not(2), x))
  ),
  T054: [['ne', 1, 2], both(1, 2)].map(count),
  T055: [['ne', 1, 2], both(1, 2)].map((x) => filter(both(not(3), x))),
  T056: [minus(minus(1, 2), 3), minus(1, 2)].map((x) =>
    append(list(where(['gt', x, zero], ['gSum', '$', 0, x])))
  ),
  T057: ['gt', 'eq'].map((op) => update(list(where([op, outstanding, zero], borrowed), 1))),
  T058: [
    update(table(over(times(c(100), clean), 2), progress, 1)),
    update(per('gMean', choose(3, c(100), zero), '$', 1)),
  ],
  T059: [2, not(2)].map((x) => filter(both(3, both(not(1), x)))),
  T060: [both(1, not(2)), not(2)].map((x) => update(list(['bottom', where(x), 3]))),
  T061: [either(either(1, 2), 3), either(1, 2)].map(filter),
  T062: [3, not(3)].map((x) => marked(x)),
  T063: [both(1, 2), either(1, 2)].map((x) => count(both(3, x))),
  T064: ['bottom', 'top'].map((op) => append(list([op, ['gSum', '$', 0, played], played]))),
}
