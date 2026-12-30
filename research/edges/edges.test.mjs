import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { createEdges } from './planner.mjs'
import { createMachine } from '../../public/program.js'
import { createGraph } from '../graph/planner.mjs'

const p = createEdges()
const read = (m) => m.view.filter((v) => v.kind === 'show').map((v) => v.value)
function run(text, rows) {
  const r = p.inspect(text)
  assert.equal(r.path, 'edges')
  const m = createMachine(r.specs[0].source)
  for (const row of rows) {
    for (const [k, v] of Object.entries(row)) assert(m.set(k, v))
    assert(m.press('추가'))
  }
  return m
}
test('checkpoint matches training and two independent pointers', () => {
  const load = (f) => readFileSync(new URL(f, import.meta.url))
  const report = JSON.parse(load('results/training.json'))
  assert.equal(createHash('sha256').update(load('model.json')).digest('hex'), report.modelSha256)
  assert.equal(report.parameters, 7002)
})
test('same reducer reads both the full and recent stream', () => {
  const m = run(
    '점수를 매일 기록할래. 전체 평균이랑 마지막 세 번 평균이 궁금해',
    [60, 10, 20, 30].map((점수) => ({ 점수 }))
  )
  assert.deepEqual(read(m), [30, 20])
  assert(m.undo())
  assert.deepEqual(read(m), [30, 30])
})
test('topic attachment differs from previous candidate', () => {
  const s = '점수를 적을래. 평균은 전체로, 합계는 최근 두 건으로 계산해'
  assert.notDeepEqual(p(s), createEdges({ near: true })(s))
  const m = run(
    s,
    [30, 10, 20].map((점수) => ({ 점수 }))
  )
  assert.deepEqual(read(m), [20, 30])
})
test('conditional projection must leave the other branch intact', () => {
  const m = run(
    '온도 기록에서 평균은 15도 이상으로, 최저는 전체로 구해줘',
    [5, 15, 17].map((온도) => ({ 온도 }))
  )
  assert.deepEqual(read(m), [16, 5])
})
test('multiple numeric fields bind independently', () => {
  const m = run('매출과 경비를 적을게. 합계는 매출로, 평균은 경비로 구해줘', [
    { 매출: 12, 경비: 3 },
    { 매출: 30, 경비: 7 },
  ])
  assert.deepEqual(read(m), [42, 5])
})
test('fallback uses the same program and guard', () => {
  const g = createGraph()
  for (const s of [
    '',
    '부서별로 금액의 합계와 건수랑 전체 합계도 알려줘',
    '할 일 목록을 만들어 줘',
  ]) {
    assert.equal(p.inspect(s).path, 'fallback')
    assert.deepEqual(p(s), g(s))
  }
})
