// Transparent hand-authored integration checks for the expanded grammar.
// These descriptive inputs and all their paraphrases are development only.
import assert from 'node:assert/strict'
import { createMachine } from '../../../public/program.js'
import { createPlanner } from '../planner.js'
import examples from '../dev/operations.json' with { type: 'json' }
import publicGoals from '../../flow/open.json' with { type: 'json' }
import { compare } from '../novelty/index.mjs'

const infer = createPlanner()
const controls = [
  // Replacing an existing maximum should lower it, including to a tie.
  [
    [['가', 17], '최댓값', 17],
    [['나', 12], '최댓값', 17],
    [['가', 8], '최댓값', 12],
    [['나', 8], '최댓값', 8],
    [['가', 7], '최댓값', 8],
  ],
  // A pair of small distances can cross the cutoff with neither row above it.
  [
    [['가', 20], '대상 수', 0],
    [['가', 15], '대상 수', 0],
    [['나', 39], '대상 수', 1],
    [['가', 1], '대상 수', 2],
    [['나', 0], '대상 수', 2],
  ],
  [
    [['가', 10], '그룹 평균', 0],
    [['나', 45], '그룹 평균', 45],
    [['가', 25], '그룹 평균', 40],
    [['나', 5], '그룹 평균', 42.5],
    [['가', 5], '그룹 평균', 45],
  ],
  [
    [['가', '23:52', '00:18', 6], '이름별 합계', [['가', 20]]],
    [
      ['나', '14:03', '14:14', 1],
      '이름별 합계',
      [
        ['가', 20],
        ['나', 10],
      ],
    ],
    [
      ['가', '14:40', '15:21', 6],
      '이름별 합계',
      [
        ['가', 55],
        ['나', 10],
      ],
    ],
    [
      ['가', '12:00', '12:01', 2],
      '이름별 합계',
      [
        ['가', 55],
        ['나', 10],
      ],
      false,
    ],
  ],
  ...[25, 37].map((total) => [
    [['가', 26], '이름별 합계', [['가', 25]]],
    [
      ['나', 9],
      '이름별 합계',
      [
        ['가', 25],
        ['나', 9],
      ],
    ],
    [
      ['가', 12],
      '이름별 합계',
      [
        ['가', total],
        ['나', 9],
      ],
    ],
  ]),
  [
    [['2028-02-29', '2028-02-29'], '건수', 0],
    [['2028-02-28', '2028-02-29'], '건수', 1],
    [{ 기준일: '2028-03-01' }, '건수', 2, null],
    [{ 기준일: '2028-02-28' }, '건수', 0, null],
  ],
  [
    [['가', '2028-02-29', '2028-02-29'], '건수', 1],
    [['나', '2028-03-01', '2028-02-29'], '건수', 1],
    [{ 기준일: '2028-03-01' }, '건수', 2, null],
    [{ 기준일: '2028-02-28' }, '건수', 0, null],
  ],
  [
    [['가', 2], '최저 항목', ['가']],
    [['가', 8], '최저 항목', ['가']],
    [['나', 5], '최저 항목', ['가', '나']],
    [['가', 8], '최저 항목', ['나']],
  ],
  [
    [['가', '봄'], '최고 항목', ['봄']],
    [['나', '여름'], '최고 항목', ['봄', '여름']],
    [['가', '여름'], '최고 항목', ['여름']],
    [['가', '여름'], '대상별 건수', [['여름', 2]]],
    [['나', '봄'], '최고 항목', ['여름', '봄']],
  ],
  [
    [[7, 3], '합계', 21],
    [[9, 2], '합계', 39],
    [[0, 80], '합계', 39],
    [[7, 0], '합계', 39],
  ],
  [
    [[200, 500], '남은 양', 300],
    [[400, 500], '남은 양', -100],
    [{ 예산: 620 }, '남은 양', 20, null],
  ],
  [
    [{ 금액: 100000 }, '남은 양', 150000],
    [{ 금액: 50000 }, '달성률 (%)', 60],
    [{ 목표: 300000 }, '달성률 (%)', 50, null],
    [{ 목표: 0 }, '달성률 (%)', 0, null],
  ],
  [
    [['가', 10, 1], '이름별 합계', [['가', 9]]],
    [['가', 0, 3], '이름별 합계', [['가', 6]]],
    [
      ['나', 8, 2],
      '이름별 합계',
      [
        ['가', 6],
        ['나', 6],
      ],
    ],
  ],
  [
    [{ 시작일: '2028-02-28', 종료일: '2028-03-01' }, '합계', 3],
    [{ 시작일: '2028-04-01', 종료일: '2028-04-01' }, '합계', 4],
  ],
  [
    [['23:30', '01:00', 30, 12000], '금액', 12000],
    [['09:00', '09:45', 15, 12000], '금액', 18000],
    [{ 시급: 14000 }, '금액', 21000, null],
    [['19:00', '19:01', 2, 14000], '금액', 21000, false],
  ],
  [
    [['가', '2028-02-28', 1, '2028-02-29'], '해당 목록', ['가']],
    [['나', '2028-02-28', 2, '2028-02-29'], '해당 목록', ['가']],
    [{ 기준일: '2028-03-01' }, '해당 목록', ['가', '나'], null],
    [['가', '2028-03-01', 1, '2028-03-01'], '해당 목록', ['나']],
  ],
  [
    [['가', '2028-02-22', '2028-02-29'], '해당 목록', ['가']],
    [['나', '2028-02-23', '2028-02-29'], '해당 목록', ['가']],
    [{ 기준일: '2028-03-01' }, '해당 목록', ['가', '나'], null],
  ],
  [
    [[20, 20], '합계', 0],
    [[21, 20], '합계', 21],
    [{ 기준값: 19 }, '합계', 41, null],
    [{ 기준값: 21 }, '합계', 0, null],
  ],
  [
    [[4, 5], '합계', 20],
    [[2, 8], '합계', 36],
    [[3, 0], '합계', 36],
  ],
]
function exercise(text, steps, id) {
  const p = infer(text)
  assert(p, 'no plan for ' + id)
  const machine = createMachine(p.source)
  const fields = machine.view
    .filter((v) => ['num', 'text', 'check'].includes(v.kind))
    .map((v) => v.label)
  const button = machine.view.find((v) => v.kind === 'button').label
  let writes = 0,
    undos = 0
  for (const [values, expectedLabel, expected, press = true] of steps) {
    if (Array.isArray(values)) assert.equal(values.length, fields.length, id)
    const pairs = Array.isArray(values)
      ? values.map((v, i) => [fields[i], v])
      : Object.entries(values)
    for (const [key, value] of pairs) machine.set(key, value)
    if (press !== null) {
      const before = machine.view
      assert.equal(machine.press(button), press, id)
      if (press) {
        const written = machine.view
        assert(machine.undo())
        assert.deepEqual(machine.view, before)
        assert(machine.press(button))
        assert.deepEqual(machine.view, written)
        writes++
        undos++
      } else assert.deepEqual(machine.view, before)
    }
    const output = machine.view.find((v) => v.label === expectedLabel)
    assert(output && !output.interactive, expectedLabel)
    assert.deepEqual(output.value, expected, id)
  }
  const projections = compare(p.packet).results
  return {
    id,
    slots: p.slots.length,
    checks: steps.length,
    writes,
    undos,
    hasUnmatchedProjection: projections.some((r) => !r.matches.length),
    choices: p.choices,
    rank: p.rank,
  }
}
assert.equal(examples.length, controls.length)
const results = examples.map((text, i) => exercise(text, controls[i], String(i + 1)))
for (const [id, i] of [
  ['R10', 15],
  ['R11', 9],
])
  results.push(exercise(publicGoals.find((x) => x.id === id).text, controls[i], id))
const sum = (k) => results.reduce((v, r) => v + r[k], 0)
console.log(
  JSON.stringify(
    {
      developmentOnly: true,
      requests: results.length,
      checks: sum('checks'),
      writes: sum('writes'),
      undos: sum('undos'),
      results,
    },
    null,
    2
  )
)
