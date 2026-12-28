// Change one dependency feeding a visible output; do not retrain or rerank.
import { readFileSync } from 'node:fs'
import assert from 'node:assert/strict'
import { createMachine } from '../../public/program.js'
import { compileFlow } from '../../public/flow-compiler.js'
import { lowerFlow } from '../../public/flow-ops.js'

const data = JSON.parse(readFileSync(new URL('predictions.json', import.meta.url)))
const findings = []
function replay(id, mutate, run) {
  const p = data.find((r) => r.id === id)
  assert(p.direct)
  const graph = lowerFlow(p.nodes)
  assert.equal(compileFlow(graph), p.source)
  const read = (src) => {
    const vm = createMachine(src)
    function add(values) {
      for (const [k, v] of Object.entries(values)) assert(vm.set(k, v))
      assert(vm.press('추가'))
    }
    return run(add, (label) => vm.view.find((v) => v.label === label).value)
  }
  const observed = read(p.source)
  const change = mutate(graph.nodes)
  const altered = compileFlow(graph)
  assert(altered)
  const changed = read(altered)
  assert.notDeepEqual(observed, changed)
  findings.push({ id, change, observed, changed, altered })
}
replay(
  'T02',
  (nodes) => {
    const row = nodes.find((n) => n[0] === 'show' && n[1] === '평균')[2][2][1]
    assert.equal(row[0], 'map')
    assert.equal(row[2][0], 'min')
    row[2] = row[2][1]
    return '상한 적용 결과 대신 원자료를 평균에 연결'
  },
  (add, value) => {
    for (const 수량 of [16, 25, 40]) add({ 수량 })
    return value('평균')
  }
)
replay(
  'T11',
  (nodes) => {
    const group = nodes.find((n) => n[1] === '묶음')[2]
    assert.equal(group[0], 'groupBy')
    group[2] = 1
    return '요일·장르 중 장르를 묶음 키에서 제거'
  },
  (add, value) => {
    for (const [이름, 분류, n] of [
      ['토요일', '소설', 2],
      ['토요일', '시집', 1],
      ['일요일', '소설', 1],
      ['일요일', '시집', 3],
    ])
      for (let i = 0; i < n; i++) add({ 이름, 분류 })
    return value('그룹별 결과')
  }
)
replay(
  'T13',
  (nodes) => {
    const result = nodes.find((n) => n[1] === '결과')[2]
    const aggregate = result[2][2][2]
    assert.equal(aggregate[0], 'mean')
    aggregate[0] = 'sum'
    return '선두 판정에 평균 대신 합계를 연결'
  },
  (add, value) => {
    for (const [이름, 점수] of [
      ['민지', 100],
      ['민지', 140],
      ['선우', 120],
      ['하늘', 90],
      ['하늘', 130],
    ])
      add({ 이름, 점수 })
    return value('공동 선두 포함')
  }
)
console.log(JSON.stringify(findings, null, 2))
