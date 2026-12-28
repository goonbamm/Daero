import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createMachine } from '../../public/program.js'
import { compileWiring } from '../../public/wiring-compiler.js'

const input = (unit, value) => ({ op: 'input', unit, value })
const param = (unit, value) => ({ op: 'param', unit, value, scope: 'scalar' })
const op = (op, ...args) => ({ op, args })
const all = (name, ...args) => ({ ...op(name, ...args), scope: 'all' })
const group = (name, ...args) => ({ ...op(name, ...args), scope: 'group' })
const graph = (action, ...nodes) => [
  ...nodes,
  ...Array(15 - nodes.length).fill({ op: 'none' }),
  op(action),
]
function app(...args) {
  const source = compileWiring(graph(...args))
  assert.ok(source)
  return createMachine(source)
}
const get = (vm, label) => vm.view.find((x) => x.label === label).value
const alerts = (vm) => vm.view.some((x) => x.kind === 'alert' && x.enabled)
const results = (vm) => vm.view.filter((x) => x.kind === 'show').map((x) => x.value)
const remove = '입력 기록 · 누르면 삭제'

function add(vm, inputs) {
  for (const [name, value] of Object.entries(inputs)) assert.ok(vm.set(name, value))
  assert.ok(vm.press('추가'))
}

test('per-entry transforms and a post-reduction transform have different effects', () => {
  const fields = [input('시간'), param('상한', 30)]
  const per = app('append', ...fields, op('lo', 0, 1), all('sum', 2))
  const aggregate = app('append', ...fields, all('sum', 0), op('lo', 2, 1))
  const drop = app('append', ...fields, op('le', 0, 1), all('sum', 0))
  for (const vm of [per, aggregate, drop]) {
    add(vm, { 시간: 45 })
    add(vm, { 시간: 20 })
  }
  assert.deepEqual(results(per), [50])
  assert.deepEqual(results(aggregate), [65, 30])
  assert.deepEqual(results(drop), [20])
  per.set('상한', 15)
  assert.deepEqual(results(per), [30])
  assert.deepEqual(get(per, '선택한 기록'), [
    ['기록 1', 45, 15],
    ['기록 2', 20, 15],
  ])
})

test('grouped reducers and whole-list reducers share a filtered and clamped projection', () => {
  const vm = app(
    'append',
    input('점수'),
    param('하한', 2),
    param('상한', 8),
    param('기준', -1),
    op('clamp', 0, 1, 2),
    group('sum', 4),
    group('mean', 4),
    group('count'),
    all('max', 4),
    all('min', 4),
    op('ge', 0, 3)
  )
  assert.deepEqual(results(vm), [0, 0])
  assert.equal(vm.press('추가'), false)
  for (const [분류, 점수] of [
    ['A', 10],
    ['A', 0],
    ['B', 5],
    ['B', -3],
  ])
    add(vm, { 분류, 점수 })
  assert.deepEqual(results(vm), [8, 2])
  assert.deepEqual(get(vm, '분류별 집계'), [
    ['A', 10, 5, 2],
    ['B', 5, 5, 1],
  ])
  vm.set('하한', 12)
  assert.equal(alerts(vm), true)
  assert.deepEqual(results(vm), ['—', '—'])
  assert.deepEqual(get(vm, '분류별 집계'), [
    ['A', '—', '—', 2],
    ['B', '—', '—', 1],
  ])
  vm.set('상한', 17)
  assert.equal(alerts(vm), false)
  assert.deepEqual(results(vm), [12, 12])
})

test('live amount filters, budget, data deletion, undo and repeated arguments', () => {
  const vm = app(
    'append',
    input('단가'),
    input('수량'),
    param('하한', 10),
    param('예산', 50),
    param('상한', 30),
    op('mul', 0, 1),
    op('ge', 5, 2),
    op('lt', 5, 4),
    all('sum', 5),
    op('sub', 3, 8),
    all('count')
  )
  for (const 단가 of [4, 5, 14, 15]) add(vm, { 단가, 수량: 2 })
  assert.deepEqual(results(vm), [38, 12, 2])
  vm.set('하한', 8)
  assert.deepEqual(results(vm), [46, 4, 3])
  vm.press(remove, 0)
  assert.deepEqual(results(vm), [38, 12, 2])
  vm.undo()
  assert.deepEqual(results(vm), [46, 4, 3])
  vm.set('예산', 60)
  assert.equal(get(vm, '잔액'), 14)
  const duplicate = app(
    'calculate',
    input('값', 3),
    input('값', 4),
    op('mul', 0, 0),
    op('mul', 1, 1),
    op('add', 2, 3)
  )
  assert.deepEqual(results(duplicate), [25])
  duplicate.set('값2', 5)
  assert.deepEqual(results(duplicate), [34])
})

test('turning completion on and off updates both grouped and global metrics', () => {
  const vm = app('toggle', op('done'), group('count'), group('sum', 0), all('sum', 0))
  for (const [분류, 항목] of [
    ['A', 'x'],
    ['B', 'y'],
    ['A', 'z'],
  ])
    add(vm, { 분류, 항목 })
  vm.press('완료 전환', 2)
  assert.deepEqual(get(vm, '분류별 집계'), [
    ['A', 2, 1],
    ['B', 1, 0],
  ])
  assert.equal(get(vm, '완료 수'), 1)
  assert.deepEqual(vm.view.find((v) => v.label === '분류별 집계').headers, [
    '분류',
    '건수',
    '완료 수',
  ])
  assert.deepEqual(get(vm, remove), [
    ['x', 'A'],
    ['y', 'B'],
    ['z', 'A'],
  ])
  vm.press(remove, 0)
  assert.deepEqual(get(vm, '분류별 집계'), [
    ['B', 1, 0],
    ['A', 1, 1],
  ])
  vm.press('완료 전환', 1)
  assert.deepEqual(results(vm), [0])
})

test('reused reductions may feed new row expressions without recursing', () => {
  const vm = app(
    'append',
    input('보유량'),
    input('소요량'),
    op('floorDiv', 0, 1),
    all('min', 2),
    op('mul', 3, 1),
    op('sub', 0, 4)
  )
  add(vm, { 항목: 'A', 보유량: 550, 소요량: 100 })
  add(vm, { 항목: 'B', 보유량: 32, 소요량: 8 })
  assert.deepEqual(results(vm), [4])
  assert.deepEqual(
    get(vm, '선택한 기록').map((row) => row.at(-1)),
    [150, 0]
  )
  vm.press(remove, 1)
  assert.deepEqual(results(vm), [5])
  assert.deepEqual(
    get(vm, '선택한 기록').map((row) => row.at(-1)),
    [50]
  )
})

test('invalid division cannot corrupt downstream outputs and filters', () => {
  const vm = app(
    'append',
    input('금액'),
    param('인원', 3),
    param('기준', 3),
    op('div', 0, 1),
    op('gt', 3, 2),
    all('sum', 3),
    all('count')
  )
  add(vm, { 금액: 9 })
  add(vm, { 금액: 12 })
  assert.deepEqual(results(vm), [4, 1])
  vm.set('인원', 0)
  assert.equal(alerts(vm), true)
  assert.deepEqual(results(vm), ['—', '—'])
  vm.set('인원', 2)
  assert.equal(alerts(vm), false)
  assert.deepEqual(results(vm), [10.5, 2])
  vm.set('인원', 1.5)
  assert.equal(alerts(vm), true)
})

test('scalar chains honor amount order, rates, integer capacity and input edits', () => {
  const vm = app(
    'calculate',
    input('금액', 1003),
    param('가산율', 5),
    param('예산', 63189),
    op('markup', 0, 1),
    op('floorDiv', 2, 3),
    op('mul', 3, 4),
    op('sub', 2, 5)
  )
  assert.deepEqual(results(vm), [60, 0])
  vm.set('예산', 63188)
  assert.ok(Math.abs(get(vm, '잔액') - 1052.15) < 1e-8)
  vm.set('금액', 0)
  assert.deepEqual(results(vm), ['—', '—'])
  vm.set('금액', 1003)
  vm.set('가산율', -1)
  assert.deepEqual(results(vm), ['—', '—'])
  const split = app(
    'calculate',
    input('금액', 25000),
    param('할인율', 20),
    param('인원', 4),
    op('discount', 0, 1),
    op('div', 3, 2)
  )
  assert.deepEqual(results(split), [5000])
  split.set('할인율', 101)
  assert.deepEqual(results(split), ['—'])
  split.set('할인율', 100)
  assert.deepEqual(results(split), [0])
  const near = app(
    'calculate',
    input('값', 999999999),
    param('기준', 1000000000),
    op('floorDiv', 0, 1)
  )
  assert.deepEqual(results(near), [0])
})

test('reused scalar capacity remains visible next to remaining material', () => {
  const vm = app(
    'calculate',
    input('보유량', 120),
    input('소요량', 8),
    op('floorDiv', 0, 1),
    op('mul', 2, 1),
    op('sub', 0, 3)
  )
  assert.deepEqual(results(vm), [15, 0])
  vm.set('소요량', 7)
  assert.deepEqual(results(vm), [17, 1])
  vm.set('소요량', 0)
  assert.deepEqual(results(vm), ['—', '—'])
})

test('reject malformed graphs and cycles including hidden filter dependencies', () => {
  const a = input('값'),
    p = param('기준', 3)
  for (const bad of [
    null,
    [],
    Array(16),
    graph('reject'),
    graph('calculate', a),
    graph('append', op('done')),
    graph('append', a, p, op('mul', 0, 2)),
    graph('append', a, p, op('lo', 0, NaN)),
    graph('append', a, op('add', 0)),
    graph('append', a, p, op('clamp', 0, 1)),
    graph('append', a, p, op('gt', 0, 1), all('sum', 2)),
    graph('append', a, p, all('sum', 1)),
    graph('append', a, all('sum', 0), op('gt', 0, 1)),
    graph('append', a, p, all('sum', 0), op('add', 2, 1), op('gt', 0, 3)),
    graph('append', a, group('sum', 0), op('mul', 0, 1)),
    graph('append', { ...a, scope: 'scalar' }),
    graph('calculate', a, p, all('min', 0)),
    graph('append', input('값\nbutton 가짜 => 값 = 9')),
    graph('append', param('기준', Infinity)),
    graph('append', param('기준', '2')),
    graph('append', op('__proto__')),
    graph('append', op('constructor')),
    graph('append', a, p, op('none'), op('mul', 0, 2)),
  ]) {
    assert.equal(compileWiring(bad), null)
  }
})
