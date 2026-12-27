// Synthetic function families, fixed training pairs and disjoint evaluation
// inputs. This measures expression search, independently of speech or text.
import { inferRule, createMachine } from '../../public/index.js'

const train = [
  [1, 2, 8],
  [2, 6, 3],
  [3, 1, 5],
  [5, 4, 7],
  [7, 3, 2],
  [9, 5, 1],
]
const withheld = [
  [0, 1, 2],
  [4, 3, 8],
  [8, 7, 5],
  [12, 9, 4],
  [21, 10, 6],
]
const functions = (a, b, c) => [
  ['line', 1, (x) => a * x + c],
  ['product', 2, (x, y) => a * x * y + c],
  ['square', 1, (x) => a * x * x - c],
  ['ratio', 2, (x, y) => (x / y) * a + b],
  ['weighted', 2, (x, y) => a * x - b * y + c],
  ['three inputs', 3, (x, y, z) => a * x + b * y - z + c],
  ['polynomial', 1, (x) => a * x * x - b * x + c],
  ['capped', 1, (x) => Math.min(5 * a + b, x * a + b)],
  ['alternating', 1, (x) => (x % 2 ? a : b)],
  // No observation above nine can reveal this break in the relationship.
  ['hidden break', 1, (x) => a * x + (x <= 9 ? c : c + 5)],
]
export function experiment() {
  const stats = {}
  for (let trial = 0; trial < 30; trial++) {
    for (const [label, n, fn] of functions(2 + ((trial * 3) % 11), 13 + (trial % 7), trial - 12)) {
      const names = ['p', 'q', 'r'].slice(0, n).map((name) => name + trial)
      const samples = train.map((point) => [...point.slice(0, n), fn(...point)])
      const result = (stats[label] ??= { n: 0, train: 0, heldOut: 0, wrong: 0, abstain: 0 })
      result.n++
      const rule = inferRule(names, samples)
      if (!rule) {
        result.abstain++
        continue
      }
      const source = [
        'app Test',
        ...names.map((k) => 'num ' + k + ' = 1'),
        'show Result = ' + rule,
      ].join('\n')
      const check = (xs) =>
        xs.every((point) => {
          try {
            const m = createMachine(source)
            for (let i = 0; i < n; i++) m.set(names[i], point[i])
            const target = fn(...point)
            return Math.abs(m.view.at(-1).value - target) <= 1e-7 * Math.max(1, Math.abs(target))
          } catch {
            return false
          }
        })
      if (check(train)) result.train++
      else throw new Error('Training pair did not round-trip ' + label + ' ' + rule)
      if (check(withheld)) result.heldOut++
      else result.wrong++
    }
  }
  return stats
}
