// Integration probes against the bounded VM. No text goals or model predictions.
import test from 'node:test'
import assert from 'node:assert/strict'
import { createMachine } from '../../public/program.js'
import { rows } from '../../public/graph-rows.js'

const remove = '입력 기록 · 누르면 삭제'
const draw = '중복 없이 추첨'
const run = (graph) => createMachine(rows({ state: ['rows'], ...graph }))
const result = (vm, label) => vm.view.find((v) => v.label === label).value

function add(vm, inputs) {
  for (const [k, v] of Object.entries(inputs)) assert.ok(vm.set(k, v))
  assert.ok(vm.press('추가'))
}

test('signed adjustment before multiplication, inclusive bounds and chronological delta', () => {
  const vm = run({
    condition: ['lower', 'upper'],
    calculation: ['product', 'minus', 'sum', 'count', 'min', 'max', 'delta', 'asc'],
    numbers: { lower: 2, upper: 12 },
  })
  assert.equal(result(vm, '최소'), 0)
  assert.equal(result(vm, '최대'), 0)
  for (const 값 of [7, 2, -4, 8]) add(vm, { 값, 수량: 2, 추가값: 1 })
  assert.deepEqual(result(vm, '선택한 기록'), [
    [2, 2, 1, 2],
    [7, 2, 1, 12],
  ])
  assert.equal(result(vm, '합계'), 14)
  assert.equal(result(vm, '개수'), 2)
  assert.equal(result(vm, '직전과 차이'), -10)
  vm.set('하한', -10)
  assert.equal(result(vm, '최소'), -10)
  vm.set('상한', 14)
  assert.equal(result(vm, '최대'), 14)
  assert.equal(result(vm, '직전과 차이'), 24)
  vm.press(remove, 2)
  assert.equal(result(vm, '직전과 차이'), 12)
  vm.undo()
  assert.equal(result(vm, '직전과 차이'), 24)
})

test('group metrics in graph order, sorted by the first metric and updated on delete', () => {
  const vm = run({
    calculation: ['groupBy', 'mean', 'sum', 'delta', 'count', 'min', 'max', 'desc'],
  })
  for (const [분류, 값] of [
    ['A', 6],
    ['B', 7],
    ['A', 4],
  ])
    add(vm, { 분류, 값 })
  assert.deepEqual(result(vm, '분류별 집계'), [
    ['B', 7, 7, 0, 1, 7, 7],
    ['A', 5, 10, -2, 2, 4, 6],
  ])
  vm.press(remove, 0)
  assert.deepEqual(result(vm, '분류별 집계')[1], ['A', 4, 4, 0, 1, 4, 4])
})

test('budget checks persist across hidden observations and goal edits', () => {
  const vm = run({
    calculation: ['plus', 'progress', 'balance', 'sum'],
    condition: ['within', 'pending'],
    numbers: { goal: 20, budget: 10 },
  })
  add(vm, { 값: 4, 추가값: 1 })
  assert.equal(result(vm, '달성률'), 0.25)
  vm.set('목표', 0)
  assert.equal(result(vm, '달성률'), 0)
  vm.set('목표', 5)
  assert.equal(result(vm, '달성률'), 1)
  vm.press('완료 전환', 0)
  assert.equal(result(vm, '합계'), 0)
  assert.equal(result(vm, '잔액'), 5)
  vm.set('값', 5)
  assert.equal(vm.press('추가'), false)
  add(vm, { 값: 4 })
  vm.press('완료 전환', 0)
  assert.equal(result(vm, '합계'), 10)
  assert.equal(result(vm, '잔액'), 0)
  vm.set('예산', 6)
  assert.equal(result(vm, '잔액'), -4)
  vm.press(remove, 1)
  assert.equal(result(vm, '잔액'), 1)
})

test('no-replacement draw and independent pick on a text-only roster', () => {
  const vm = run({ state: ['rows', 'name'], action: ['append', 'draw', 'pick'] })
  assert.equal(
    vm.view.some((v) => v.kind === 'num'),
    false
  )
  for (const button of ['추첨', draw, '추첨 초기화']) assert.equal(vm.press(button), false)
  for (const 항목 of ['A', 'B', 'C']) add(vm, { 항목 })
  const winners = new Set()
  for (let i = 0; i < 3; i++) {
    assert.ok(vm.press(draw))
    winners.add(result(vm, '추첨 결과')[0])
  }
  assert.deepEqual(winners, new Set(['A', 'B', 'C']))
  assert.equal(vm.press(draw), false)
  assert.ok(vm.press('추첨'))
  assert.equal(vm.press(draw), false)
  assert.ok(vm.press(remove, 2))
  add(vm, { 항목: 'D' })
  assert.ok(vm.press(draw))
  assert.deepEqual(result(vm, '추첨 결과'), ['D'])
  assert.equal(vm.press(draw), false)
  assert.ok(vm.press('추첨 초기화'))
  assert.ok(vm.press(draw))
  assert.deepEqual(result(vm, remove), [['A'], ['B'], ['D']])
})

test('shuffle, filtered draw, toggle and delete use consistent identities', () => {
  const vm = run({
    state: ['rows', 'name'],
    condition: ['pending'],
    action: ['draw', 'shuffle', 'toggle'],
    calculation: ['delta'],
  })
  assert.equal(vm.press('섞기'), false)
  for (const [항목, 값] of [
    ['A', 4],
    ['B', 2],
    ['C', 3],
  ])
    add(vm, { 항목, 값 })
  vm.press('섞기')
  assert.equal(result(vm, '직전과 차이'), 1)
  const [a, b, c] = result(vm, remove)
  vm.press('완료 전환', 0)
  vm.press(remove, 1)
  assert.deepEqual(result(vm, remove), [a, c])
  assert.ok(vm.press(draw))
  assert.deepEqual(result(vm, '추첨 결과'), c)
  assert.equal(vm.press(draw), false)
  vm.press('완료 전환', 0)
  assert.ok(vm.press(draw))
  assert.deepEqual(result(vm, '추첨 결과'), a)
  assert.ok(!result(vm, remove).some((entry) => entry[0] === b[0]))
})

test('date required, names trimmed and unique, text retained only on rejection', () => {
  const vm = run({ state: ['rows', 'date'], condition: ['unique'] })
  vm.set('항목', '  A  ')
  assert.equal(vm.press('추가'), false)
  assert.throws(() => vm.set('날짜', '2027-02-29'))
  add(vm, { 날짜: '2028-02-29' })
  assert.deepEqual(result(vm, remove), [['A', '2028-02-29']])
  assert.equal(vm.read('항목'), '')
  vm.set('항목', ' A')
  assert.equal(vm.press('추가'), false)
  assert.equal(vm.read('항목'), ' A')
  vm.press(remove, 0)
  assert.ok(vm.press('추가'))
})

test('closed labels, safe numeric defaults, no code injection and stable conflicts', () => {
  for (const graph of [null, {}, { state: 'rows' }]) assert.equal(rows(graph), null)
  const attack = '1\nbutton X => 값 = 99'
  const graph = {
    state: ['rows', attack],
    calculation: ['balance', 'progress', 'minus', 'plus', 'asc', 'desc', attack],
    condition: ['lower', 'upper', attack],
    numbers: { budget: attack, goal: Infinity, lower: 1e-7, upper: 1e14 },
  }
  assert.ok(!rows(graph).includes(attack))
  const vm = run(graph)
  assert.equal(vm.read('예산'), 100)
  assert.equal(vm.read('목표'), 100)
  assert.equal(vm.read('하한'), 1e-7)
  assert.equal(vm.read('상한'), 100)
  add(vm, { 값: 7, 추가값: 2 })
  add(vm, { 값: 3 })
  assert.equal(result(vm, '잔액'), 94)
  assert.deepEqual(result(vm, '선택한 기록'), [
    [3, 2, 1],
    [7, 2, 5],
  ])
})

test('deletion reindexes every permutation, including first and last positions', (t) => {
  const random = t.mock.method(Math, 'random')
  for (const first of [0, 0.34, 0.67]) {
    for (const second of [0, 0.5]) {
      for (const deleted of [0, 1, 2]) {
        const vm = run({ state: ['rows', 'name'], action: ['shuffle'] })
        for (const 항목 of ['A', 'B', 'C']) add(vm, { 항목 })
        const samples = [first, second]
        random.mock.mockImplementation(() => samples.shift())
        vm.press('섞기')
        const expected = result(vm, remove).slice()
        expected.splice(deleted, 1)
        vm.press(remove, deleted)
        assert.deepEqual(result(vm, remove), expected)
        add(vm, { 항목: 'D' })
        assert.deepEqual(result(vm, remove), [...expected, ['D']])
      }
    }
  }
})
