import { createMachine } from '../../public/program.js'
import assert from 'node:assert/strict'
import { lines, read } from './blind/common.mjs'
const packet = lines(read(new URL('./results/free/review.jsonl', import.meta.url)))
const tested = []
function check(i, rows, expected, submit = true) {
  const m = createMachine(packet[i].specs[0].source)
  assert(rows.length >= 2)
  for (const [index, row] of rows.entries()) {
    for (const [label, v] of Object.entries(row)) assert(m.set(label, v))
    if (submit) assert(m.press('추가'))
    const result = m.view.filter((v) => v.kind === 'show').map((v) => v.value)
    assert.deepEqual(result, expected[index])
  }
  tested.push(packet[i].key)
}
check(
  5,
  [1, 2, 4, 6, 8].map((값) => ({ 값 })),
  [
    [1, 1, 1],
    [2, 1.5, 1],
    [3, 7 / 3, 1],
    [4, 3.25, 1],
    [5, 5, 1],
  ]
)
check(
  13,
  [90, 20, 10].map((요금) => ({ 요금 })),
  [
    [90, 90],
    [55, 110],
    [40, 30],
  ]
)
check(
  17,
  [
    { 무게: 5, 비용: 20 },
    { 무게: 1, 비용: 16 },
  ],
  [
    [20, 5],
    [36, 3],
  ]
)
check(
  21,
  [
    { 가로: 4, 세로: 2 },
    { 가로: 7, 세로: 5 },
  ],
  [
    [8, 12],
    [35, 24],
  ],
  false
)
check(
  25,
  [50000, 60000, 100].map((가격) => ({ 가격 })),
  [
    [0, 50000],
    [1, 110000],
    [1, 110100],
  ]
)
check(
  26,
  [90, 20, 5, 2].map((점수) => ({ 점수 })),
  [
    [90, 90],
    [90, 55],
    [90, 115 / 3],
    [90, 9],
  ]
)
const reviews = lines(read(process.argv[2]))
assert.deepEqual(
  reviews
    .filter((x) => x.pass)
    .map((x) => x.key)
    .sort(),
  tested.sort()
)
console.log('Verified every positive program', tested.length)
