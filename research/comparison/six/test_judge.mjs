import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { judge } from './judge.mjs'
const goals = JSON.parse(readFileSync(new URL('./goals.json', import.meta.url)))
for (const goal of goals) {
  const { inputs, output, expected } = goal
  const row = {
    labels: [...inputs, output].map((x) => x.replaceAll(' ', '')),
    initial: [1, 1],
    initialResult: goal.initial,
    first: [goal.firstEdit.expected, goal.firstEdit.expected],
    readings: expected,
    retained: expected.at(-1),
    singles: goal.expectedSingles,
  }
  assert(judge(goal, row).passed, goal.id)
  for (const changed of [
    { labels: [inputs[1], inputs[0], output] },
    { labels: [...inputs, ''] },
    { readings: [] },
    { first: [0.333123, null] },
    { retained: expected.at(-1) + 1 },
    { singles: [null, null] },
    { initial: [0, 0] },
    { initialResult: null },
    { error: 'detached', stage: 'browser' },
  ]) {
    assert(!judge(goal, { ...row, ...changed }).passed, goal.id)
  }
  const swapped = { ...row, labels: [inputs[1], inputs[0], output] }
  assert(judge(goal, { ...swapped, swapped }).byLabel)
  assert(!judge(goal, { ...swapped, swapped: { ...swapped, retained: null } }).byLabel)
}
console.log('Checked positive, negative and order-sensitive cases for', goals.length, 'goals')
