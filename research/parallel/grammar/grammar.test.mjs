import assert from 'node:assert/strict'
import test from 'node:test'
import { encode, fields } from '../../relations/codec.js'
import { lower } from '../../relations/lower.js'
import { createMachine } from '../../../public/program.js'
import { synthesize } from './index.mjs'

// These are independent regression checks. Exercise the first graph as a
// real user would, preserving field order and reading exactly one output.
function run(request, rows) {
  const pool = synthesize(request)
  assert.ok(pool.length > 0 && pool.length <= 24, request)
  const distinct = new Set()
  let previous = 1
  for (const { slots, title, score } of pool) {
    assert.ok(score >= 0 && score <= previous)
    previous = score
    const signature = JSON.stringify(slots)
    assert.ok(!distinct.has(signature))
    distinct.add(signature)
    const { source } = lower(encode(title, slots))
    createMachine(source)
  }
  const { slots, title } = pool[0]
  const vm = createMachine(lower(encode(title, slots)).source)
  const form = slots.filter(([op]) => fields.has(op))
  function submit(row) {
    assert.equal(row.length, form.length, JSON.stringify(form))
    form.forEach(([, label], i) => vm.set(label, row[i]))
    assert.ok(vm.press(vm.view.find((v) => v.kind === 'button').id))
  }
  const read = () => vm.view.find((v) => v.label === '결과').value
  const states = [read()]
  for (const row of rows) {
    submit(row)
    states.push(read())
  }
  assert.ok(vm.undo())
  assert.deepEqual(read(), states.at(-2))
  submit(rows.at(-1))
  assert.deepEqual(read(), states.at(-1))
  return read()
}

test('applying a predicate before and after aggregation gives different results', () => {
  const rows = [
    ['가', 20],
    ['나', 51],
    ['가', 30],
  ]
  assert.deepEqual(
    run('선수마다 매번 점수를 적어서 선수별 합계가 50점 이상인 선수의 이름만 보여 줘.', rows),
    ['가', '나']
  )
  assert.deepEqual(run('선수별로 매번 점수가 50점 이상인 것만 합쳐 줘.', rows), [['나', 51]])
})
test('conjunction, negation and replacement', () => {
  const rows = [
    ['봄', true, false],
    ['여름', true, false],
    ['가을', false, false],
    ['봄', true, true],
  ]
  assert.deepEqual(
    run(
      '창작자별로 계약 여부, 지급 여부를 고쳐 가며 체크해. 계약은 했는데 지급은 안 한 이름만 볼래.',
      rows
    ),
    ['여름']
  )
})
test('disjunction with date keys', () => {
  const rows = [
    ['2026-02-09', false, false],
    ['2026-02-10', false, true],
    ['2026-02-11', true, false],
  ]
  assert.deepEqual(
    run('날짜별로 출근 여부와 교육 여부를 고쳐 적을게. 하나라도 해당하는 날만 볼래.', rows),
    ['2026-02-10', '2026-02-11']
  )
})
test('ranking, ties and filter placement', () => {
  const rows = [
    ['가', 15, 12],
    ['나', 10, 7],
    ['다', 8, 7],
  ]
  assert.deepEqual(
    run(
      '그룹마다 대기 시간과 점수를 고쳐 적어. 10분 이내인 것 중 제일 높은 점수인 그룹 이름을 동점까지 골라 줘.',
      rows
    ),
    ['나', '다']
  )
  assert.deepEqual(
    run(
      '그룹마다 대기 시간과 점수를 고쳐 적어. 제일 높은 점수인 그룹 중 10분 이내인 이름만 동점까지 골라 줘.',
      rows
    ),
    []
  )
  assert.deepEqual(
    run('최종 등록한 팀별 점수의 순위를 매겨 줘.', [
      ['가', 2],
      ['나', 8],
      ['다', 8],
    ]),
    [
      ['나', 8, 1],
      ['다', 8, 1],
      ['가', 2, 3],
    ]
  )
})
test('weighted ratio and zero denominator', () => {
  const rows = [
    ['A', 0, 0],
    ['B', 2, 1],
    ['C', 8, 1],
  ]
  assert.equal(
    run('회차별로 참가 인원과 응모 인원을 고쳐 적어. 각각 합치면 응모율은 몇 퍼센트야?', rows),
    20
  )
})
test('two grouped reductions keep distinct column identities', () => {
  assert.deepEqual(
    run('선수별로 매회 거리를 기록해. 가장 긴 거리와 평균 거리의 차이가 얼마야?', [
      ['가', 3],
      ['나', 3],
      ['가', 8],
    ]),
    [
      ['가', 2.5],
      ['나', 0],
    ]
  )
})
test('calendar boundaries and overnight duration', () => {
  assert.deepEqual(
    run('기간별로 시작일과 종료일을 고쳐 적을게. 양 끝을 다 포함해서 주말이 며칠이야?', [
      ['A', '2026-02-07', '2026-02-08'],
      ['B', '2026-02-09', '2026-02-09'],
    ]),
    [
      ['A', 2],
      ['B', 0],
    ]
  )
  assert.equal(
    run('매회 시작 시각과 종료 시각을 적을게. 자정을 지나도 평균 몇 분 걸렸지?', [
      ['23:55', '00:10'],
      ['12:20', '12:40'],
    ]),
    17.5
  )
})
test('coercion of Korean number words, free allowance and discrete price', () => {
  assert.deepEqual(
    run('강의마다 마지막 참여 시간은 처음 15분이 무료야. 10분마다 천 원이면 각각 얼마야?', [
      ['A', 14],
      ['B', 26],
    ]),
    [
      ['A', 0],
      ['B', 2000],
    ]
  )
})
test('candidate pool is bounded and deterministic with conflicting model hints', () => {
  const request = '강좌별로 참가자 수를 누적해 줘.'
  const hints = {
    fields: ['text', 'num', 'num'],
    write: 'upsert',
    output: 'list',
    ops: { div: 0.8 },
  }
  const a = synthesize(request, hints)
  assert.deepEqual(a, synthesize(request, hints))
  const deferred = synthesize(request, hints, true)
  assert.deepEqual(deferred[0], a[0])
  for (const { title, slots } of deferred) encode(title, slots)
  assert.ok(a.length > 1 && a.length <= 24)
  assert.ok(a.some(({ slots }) => slots.filter(([op]) => op === 'num').length === 2))
  assert.deepEqual(synthesize(' '), [])
  assert.deepEqual(synthesize('가'.repeat(513)), [])
})
