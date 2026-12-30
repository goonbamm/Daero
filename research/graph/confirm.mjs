// Independent execution of candidate passes on the sealed, method-masked packet.
import assert from 'node:assert/strict'
import { createMachine } from '../../public/program.js'
import { lines, read } from './blind/common.mjs'
const dir = new URL('./results/free/', import.meta.url)
const packet = lines(read(new URL('review.jsonl', dir)))
const checked = []
function trial(index, inputs, outputs, save = true) {
  const m = createMachine(packet[index].specs[0].source)
  assert(inputs.length >= 2)
  for (const [i, row] of inputs.entries()) {
    for (const [key, v] of Object.entries(row)) assert(m.set(key, v))
    if (save) assert(m.press('추가'))
    assert.deepEqual(
      m.view.filter((x) => ['show', 'table'].includes(x.kind)).map((x) => x.value),
      outputs[i]
    )
  }
  checked.push(index)
}
const pairs = (a, b) =>
  [
    ['갑', 30],
    ['을', 7],
    ['갑', 12],
  ].map(([x, y]) => ({ [a]: x, [b]: y }))
trial(6, pairs('업체', '금액'), [
  [[['갑', 1, 30]], 30],
  [
    [
      ['갑', 1, 30],
      ['을', 1, 7],
    ],
    37,
  ],
  [
    [
      ['갑', 2, 42],
      ['을', 1, 7],
    ],
    49,
  ],
])
trial(
  11,
  [40, 10, 12, 8].map((점수) => ({ 점수 })),
  [
    [40, 40],
    [25, 40],
    [62 / 3, 40],
    [10, 12],
  ]
)
trial(
  12,
  [{ 금액: 1000 }, { 금액: 50 }],
  [
    [180, 820],
    [9, 41],
  ],
  false
)
trial(14, pairs('사람', '금액'), [
  [[['갑', 30, 1]], 30],
  [
    [
      ['갑', 30, 1],
      ['을', 7, 1],
    ],
    37,
  ],
  [
    [
      ['갑', 42, 2],
      ['을', 7, 1],
    ],
    49,
  ],
])
trial(18, pairs('난이도', '값'), [
  [[['갑', 1, 30, 30]]],
  [
    [
      ['갑', 1, 30, 30],
      ['을', 1, 7, 7],
    ],
  ],
  [
    [
      ['갑', 2, 21, 30],
      ['을', 1, 7, 7],
    ],
  ],
])
trial(19, pairs('방', '기온'), [
  [[['갑', 30, 30]]],
  [
    [
      ['갑', 30, 30],
      ['을', 7, 7],
    ],
  ],
  [
    [
      ['갑', 12, 30],
      ['을', 7, 7],
    ],
  ],
])
trial(
  25,
  [19999, 20000, 22000].map((금액) => ({ 금액 })),
  [
    [0, 0],
    [1, 20000],
    [2, 42000],
  ]
)
trial(
  27,
  [
    { 금액: 1000, 인원: 3 },
    { 금액: 300, 인원: 2 },
  ],
  [
    [1000, 70, 1070, 357],
    [300, 21, 321, 161],
  ],
  false
)
trial(
  28,
  [15, 0, 6].map((거리) => ({ 거리 })),
  [
    [15, 15],
    [15, 7.5],
    [21, 7],
  ]
)
const card = createMachine(packet[2].specs[0].source)
const show = (m, key) => m.view.find((x) => x.label === key).value
for (const [word, meaning] of [
  ['Apfel', '사과'],
  ['Birne', '배'],
]) {
  assert(card.set('앞면', word) && card.set('뒷면', meaning) && card.press('카드 추가'))
}
assert(card.press('복습 시작'))
const first = show(card, '문제')
for (const button of ['다시 볼게요', '맞았어요']) {
  assert(card.press('정답 확인'))
  assert.equal(show(card, '정답'), { Apfel: '사과', Birne: '배' }[show(card, '문제')])
  assert(card.press(button))
}
assert(card.press('오답만 다시'))
assert.equal(show(card, '문제'), first)
assert.equal(show(card, '남은 카드'), 1)
checked.push(2)
const goal = createMachine(packet[16].specs[0].source)
for (const 거리 of [15, 60, 3]) assert(goal.set('거리', 거리) && goal.press('추가'))
assert.equal(show(goal, '남은 양'), -3)
const reviews = lines(read(process.argv[2]))
assert.deepEqual(
  reviews
    .filter((x) => x.pass)
    .map((x) => x.key)
    .sort(),
  checked.map((i) => packet[i].key).sort()
)
console.log(checked.length, 'positive offers verified and over-goal failure reproduced')
