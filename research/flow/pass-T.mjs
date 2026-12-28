#!/usr/bin/env node
// Run from research/flow using node pass-T.mjs [path/to/targeted-review.json].
import { readFileSync } from 'node:fs'
import assert from 'node:assert/strict'
import { createMachine } from '../../public/program.js'

const samples = JSON.parse(
  readFileSync(process.argv[2] ?? new URL('./targeted-review.json', import.meta.url), 'utf8')
)
function start(key) {
  const { source } = samples.find(({ id, sample }) => id + sample === key)
  const machine = createMachine(source)
  const value = (label) => {
    const result = machine.view.find((v) => v.label === label)
    assert.ok(result, key + ' ' + label)
    return result.value
  }
  const set = (name, x) => assert.equal(machine.set(name, x), true)
  const press = (name, index) => assert.equal(machine.press(name, index), true)
  const add = (fields, button = '추가') => {
    for (const [name, x] of Object.entries(fields)) set(name, x)
    press(button)
  }
  const verify = (event, label, expected) => {
    const actual = value(label)
    console.log(key, event, label, JSON.stringify(actual))
    assert.deepEqual(actual, expected)
  }
  const undo = () => assert.equal(machine.undo(), true)
  return {
    add,
    press,
    set,
    verify,
    undo,
    controls: () => machine.view.filter((v) => v.interactive).map((v) => v.label),
  }
}

// Last addition undone, previous rows preserved. T02A tests the formula only.
for (const [key, name] of [
  ['T02A', '횟수'],
  ['T02B', '수량'],
]) {
  const { add, verify, undo } = start(key)
  for (const [pages, mean] of [
    [16, 16],
    [25, 20.5],
    [40, 22],
  ]) {
    add({ [name]: pages })
    verify('+' + pages, '평균', mean)
  }
  undo()
  verify('실행 취소', '평균', 20.5)
  add({ [name]: 19 })
  verify('+19', '평균', 20)
}

// T03 requires explicit notice when no records qualify. T04 does not.
// Probe both numerical boundaries even if the unit label is incompatible.
for (const [key, name, label, limit] of [
  ['T03A', '단가', '최대', 10],
  ['T03B', '수량', '최댓값', 10],
  ['T04A', '점수', '최댓값', 25],
  ['T04B', '수량', '최대', 25],
]) {
  const { add, verify } = start(key)
  for (const [x, y] of [
    [limit - 2, 0],
    [limit - 1, 0],
    [limit, limit],
    [limit + 6, limit + 6],
    [limit + 1, limit + 6],
  ]) {
    add({ [name]: x })
    verify('+' + x, label, y)
    if (x === limit - 1 && (key === 'T03A' || key === 'T04B')) verify('미달', '선택한 기록', [])
  }
}
{
  const { add, verify, undo } = start('T06B')
  for (const [p, q] of [
    [4000, 3],
    [6500, 2],
    [3000, 5],
  ]) {
    add({ 단가: p, 수량: q })
    verify(p + '×' + q, '최소', 12000)
  }
  verify('초기', '선택한 기록', [
    ['기록 1', 4000, 3, 12000],
    ['기록 2', 6500, 2, 13000],
    ['기록 3', 3000, 5, 15000],
  ])
  undo()
  verify('실행 취소', '최소', 12000)
  verify('실행 취소', '단가', 3000)
  add({ 수량: 3 })
  verify('3000×3', '최소', 9000)
  verify('정정', '선택한 기록', [
    ['기록 1', 4000, 3, 12000],
    ['기록 2', 6500, 2, 13000],
    ['기록 3', 3000, 3, 9000],
  ])
}
{
  const { add, verify, press, set } = start('T07B')
  for (const [minutes, count] of [
    [29, 0],
    [30, 0],
    [31, 1],
    [31, 2],
    [39, 3],
  ]) {
    add({ 입력_소요_시간: minutes }, '기록')
    verify('+' + minutes, '건수', count)
  }
  press('전체 기록', 2)
  verify('선택', '입력_소요_시간', 31)
  set('입력_소요_시간', 30)
  press('수정 저장')
  verify('31→30', '건수', 2)
  verify('정정', '전체 기록', ['29', '30', '30', '31', '39'])
}
{
  const { add, verify } = start('T11A')
  const rows = []
  for (const [day, genre, n] of [
    ['토요일', '소설', 2],
    ['토요일', '시집', 1],
    ['일요일', '소설', 1],
    ['일요일', '시집', 3],
  ]) {
    rows.push([day, genre, 0])
    for (let i = 0; i < n; i++) {
      add({ 이름: day, 분류: genre }) // no numeric input
      rows.at(-1)[2]++
      verify(day + ' ' + genre, '그룹별 결과', rows)
    }
  }
  add({ 이름: '일요일', 분류: '소설' })
  verify('추가', '그룹별 결과', [
    ['토요일', '소설', 2],
    ['토요일', '시집', 1],
    ['일요일', '소설', 2],
    ['일요일', '시집', 3],
  ])
}
{
  const { add, verify } = start('T13B')
  for (const [person, points, leaders] of [
    ['민지', 100, [['민지', 100]]],
    ['민지', 140, [['민지', 120]]],
    [
      '선우',
      120,
      [
        ['민지', 120],
        ['선우', 120],
      ],
    ],
    [
      '하늘',
      90,
      [
        ['민지', 120],
        ['선우', 120],
      ],
    ],
    [
      '하늘',
      130,
      [
        ['민지', 120],
        ['선우', 120],
      ],
    ],
  ]) {
    add({ 이름: person, 점수: points })
    verify(person + ' ' + points, '공동 선두 포함', leaders)
  }
  verify('초기', '그룹별 결과', [
    ['민지', 120],
    ['선우', 120],
    ['하늘', 110],
  ])
  add({ 이름: '하늘', 점수: 170 })
  verify('하늘 170', '그룹별 결과', [
    ['민지', 120],
    ['선우', 120],
    ['하늘', 130],
  ])
  verify('하늘 170', '공동 선두 포함', [['하늘', 130]])
}
// T14A displays a sorted list. Observe whether it selects the joint winners.
{
  const { add, verify } = start('T14A')
  for (const [menu, stars] of [
    ['제육', 5],
    ['제육', 3],
    ['불고기', 4],
    ['불고기', 4],
    ['불고기', 4],
    ['두부', 3],
    ['두부', 4],
  ])
    add({ 항목: menu, 점수: stars })
  verify('초기', '비교 순위 · 평균 점수 내림차순', [
    ['제육', 4],
    ['불고기', 4],
    ['두부', 3.5],
  ])
  add({ 항목: '두부', 점수: 5 })
  verify('두부 5', '비교 순위 · 평균 점수 내림차순', [
    ['제육', 4],
    ['불고기', 4],
    ['두부', 4],
  ])
}
// Earlier rows in these samples can only be removed. Check the actual
// pre-change outputs and controls without clearing or rebuilding a history.
for (const [key, inputs, label, expected] of [
  ['T01A', [30, 60, 105].map((시간) => ({ 시간 })), '평균', 50],
  [
    'T10A',
    [
      ['안방', '아침', 52],
      ['안방', '아침', 58],
      ['안방', '저녁', 65],
      ['작은방', '아침', 61],
      ['작은방', '저녁', 49],
      ['작은방', '저녁', 54],
    ].map(([이름, 분류, 거리]) => ({ 이름, 분류, 거리 })),
    '그룹별 결과',
    [
      ['안방', '아침', 58],
      ['안방', '저녁', 65],
      ['작은방', '아침', 61],
      ['작은방', '저녁', 54],
    ],
  ],
  [
    'T12A',
    [
      ['하천길', '맑음', 2],
      ['하천길', '흐림', 3],
      ['공원', '맑음', 1],
      ['공원', '흐림', 2],
    ].flatMap(([이름, 분류, n]) => Array(n).fill({ 이름, 분류 })),
    '그룹별 결과',
    [
      ['하천길', '맑음', 2],
      ['하천길', '흐림', 3],
      ['공원', '맑음', 1],
      ['공원', '흐림', 2],
    ],
  ],
]) {
  const { add, verify, controls } = start(key)
  for (const input of inputs) add(input)
  verify('초기', label, expected)
  assert.deepEqual(controls(), ['추가', key === 'T01A' ? '입력 기록 · 누르면 삭제' : '누르면 삭제'])
  console.log(key, '기록 동작', controls())
}
