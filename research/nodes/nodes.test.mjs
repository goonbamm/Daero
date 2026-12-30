import { test } from 'node:test'
import assert from 'node:assert/strict'
import { forward } from './network.mjs'
import { createNodes, compile } from './planner.mjs'
import { createMachine } from '../../public/program.js'
import parity from './results/parity.json' with { type: 'json' }
const p = createNodes()
const app = (s) => {
  const r = p.inspect(s)
  assert.equal(r.path, 'nodes')
  return createMachine(r.specs[0].source)
}
const values = (m) => m.view.filter((x) => x.kind === 'show').map((x) => x.value)
test('decoder parity', () => {
  let max = 0
  parity.x.forEach((row, i) =>
    forward(row.filter(Boolean)).forEach((v, j) =>
      v.forEach((x, k) => (max = Math.max(max, Math.abs(x - parity.y[i][j][k]))))
    )
  )
  console.log('maximum logit deviation', max)
  assert(max < 0.0001)
})
test('independent states, ratio, reset, undo', () => {
  const m = app('성공 실패 버튼으로 합계랑 성공률을 표시하고 초기화')
  m.press('성공')
  m.press('실패')
  assert.deepEqual(values(m), [1, 1, 2, 50])
  m.press('전체 비우기')
  assert.deepEqual(values(m), [0, 0, 0, 0])
  m.undo()
  assert.deepEqual(values(m), [1, 1, 2, 50])
})
test('numeric input and shared state', () => {
  const m = app('수량을 입력하고 입고와 출고, 재고 초기화')
  m.set('수량', 9)
  m.press('더하기')
  m.set('수량', 4)
  m.press('빼기')
  assert.deepEqual(values(m), [5])
})
test('queue and deletion', () => {
  const m = app('대기자 이름을 등록하고 순서대로 호출하고 삭제')
  for (const x of ['가', '나', '다']) {
    m.set('이름', x)
    m.press('추가')
  }
  m.press('눌러서 삭제', 1)
  m.press('호출')
  assert.deepEqual(values(m), ['가', 1, '다'])
})
test('invalid edge rejected', () => {
  const r = p.inspect('수량을 입력하고 입고와 출고, 재고 초기화')
  r.nodes.find((n) => n.id === 'primary').target = 'b'
  assert.throws(() => compile(r.nodes))
})
