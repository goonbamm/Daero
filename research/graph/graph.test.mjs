import { test } from 'node:test'
import assert from 'node:assert/strict'
import { compile } from './dag.mjs'
import { createGraph, design } from './planner.mjs'
import { createMachine } from '../../public/program.js'
const sample = '부품별로 단가와 수량을 기록해 매출 합계와 가중평균 단가, 전체 합계를 보고 싶어'
const run = (g) => createMachine(compile(g)[0].source)
const values = (m) => m.view.filter((x) => ['table', 'show'].includes(x.kind)).map((x) => x.value)
function send(m, data) {
  for (const [key, val] of Object.entries(data)) assert(m.set(key, val))
  assert(m.press('추가'))
}
test('shared product, weighted group results, downstream fold, edit and undo', () => {
  const g = design(sample)
  assert.equal(g.nodes.filter((n) => n.op === 'mul').length, 1)
  g.nodes.push({ id: 'peak', op: 'fold', args: [g.outputs[0].refs[1]], fn: 'max' })
  g.outputs.push({ kind: 'show', label: '최고 매출', refs: ['peak'] })
  g.nodes.reverse()
  const m = run(g)
  for (const [부품, 단가, 수량] of [
    ['A', 3, 2],
    ['B', 7, 0],
    ['A', 9, 1],
  ])
    send(m, { 부품, 단가, 수량 })
  assert.deepEqual(values(m), [
    [
      ['A', 15, 5],
      ['B', 0, 0],
    ],
    15,
    15,
  ])
  assert(m.press('수정', 1))
  send(m, { 수량: 3 })
  assert.deepEqual(values(m), [
    [
      ['A', 15, 5],
      ['B', 21, 7],
    ],
    36,
    21,
  ])
  assert(m.press('삭제', 0))
  assert.deepEqual(values(m), [
    [
      ['B', 21, 7],
      ['A', 9, 9],
    ],
    30,
    21,
  ])
  assert(m.undo())
  assert.equal(values(m)[1], 36)
})
test('reject malformed links, scopes and instructions', () => {
  for (const change of [
    (g) => (g.nodes[4].args[0] = 'missing'),
    (g) => (g.nodes[4].args[0] = 'n4'),
    (g) => (g.nodes[4].args[0] = 'n1'),
    (g) => (g.nodes[4].op = 'eval'),
    (g) => (g.nodes[1].name = 'a\nstate b'),
    (g) => (g.nodes[1].id = 'n0'),
    (g) => (g.outputs[1].refs[0] = 'n4'),
    (g) => (g.outputs[0].refs[1] = 'n9'),
    (g) => (g.nodes[2].live = true),
    (g) => g.nodes[4].args.pop(),
  ]) {
    const g = design(sample)
    change(g)
    assert.throws(() => compile(g))
  }
})
test('a range and multiple projections share one filtered stream', () => {
  const m = run(design('점수를 기록하고 10점 이상 30점 미만의 합계와 평균, 건수 보여줘'))
  for (const 점수 of [2, 10, 24, 30]) send(m, { 점수 })
  assert.deepEqual(values(m), [34, 17, 2])
})
test('midnight wrap and rolling window', () => {
  const m = run(design('시작과 종료를 기록하면 최근 2건 평균 시간과 총시간을 보여 줘'))
  for (const [시작, 종료] of [
    ['08:00', '09:00'],
    ['23:50', '00:10'],
    ['13:00', '13:30'],
  ])
    send(m, { 시작, 종료 })
  assert.deepEqual(values(m), [25, 50])
})
test('live limit, derived amounts and zero policy', () => {
  const m = run(design('지출을 적을 때 예산의 남은 잔액, 초과분과 비율 보여줘'))
  send(m, { 지출: 120 })
  assert(m.set('예산', 100))
  assert.deepEqual(values(m), [120, 0, 20, 120])
  assert(m.set('예산', 0))
  assert.deepEqual(values(m), [120, 0, 120, 0])
})
test('typed graph formula and session guard', () => {
  const m = run(design('금액에 10% 부가세를 붙여서 세금과 인당 금액을 알려줘'))
  m.set('금액', 120)
  m.set('인원', 3)
  assert.deepEqual(values(m), [120, 12, 132, 44])
  const p = createGraph()
  assert.equal(p.inspect(sample).path, 'graph')
  assert.equal(p.inspect('줄넘기 1번 할 때마다 눌러서 셀래').path, 'contrast')
  assert.equal(p(''), null)
})
