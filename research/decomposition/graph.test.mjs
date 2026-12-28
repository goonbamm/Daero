import test from 'node:test'
import assert from 'node:assert/strict'
import { compileGraph, inferGraph, withTransformer } from '../../public/graph.js'
import { createMachine } from '../../public/program.js'
import { proposalFor } from '../../public/schema.js'
import { encode } from '../../public/graph-net.js'

test('formula recalculates when rates and quantities change, rejects invalid denominators', () => {
  const source = compileGraph({
    state: ['formula', 'quantity', 'people', 'rate'],
    condition: ['whole'],
    calculation: ['product', 'markup', 'share', 'remainder'],
    action: ['recalculate'],
    numbers: { rate: 10, people: 3 },
  })
  const vm = createMachine(source)
  const output = () => vm.view.filter((r) => r.kind === 'show').map((r) => r.value)
  vm.set('가격', 100)
  vm.set('수량', 2)
  assert.deepEqual(output(), [220, 73, 1])
  vm.set('인원', 0)
  assert.deepEqual(output(), ['—', '—', '—'])
  vm.set('인원', 2)
  vm.set('가산율', 20)
  assert.deepEqual(output(), [240, 120, 0])
})
test('affordable item count cannot divide by zero', () => {
  const vm = createMachine(
    compileGraph({
      state: ['formula'],
      condition: ['whole'],
      calculation: ['discount', 'capacity', 'remainder'],
      action: ['recalculate'],
      numbers: { rate: 20, budget: 1700 },
    })
  )
  const output = () => vm.view.filter((r) => r.kind === 'show').map((r) => r.value)
  assert.deepEqual(output(), [800, 2, 100])
  vm.set('할인율', 100)
  assert.deepEqual(output(), ['—', '—', '—'])
})
test('numeric pointers use context, not the digits as embeddings', () => {
  const a = encode('예산 100,000원으로'),
    b = encode('예산 123원으로')
  assert.deepEqual(a.ids, b.ids)
  assert.notDeepEqual(a.tokens, b.tokens)
  assert.notDeepEqual(a.ids[1], encode('목표 123개').ids[1])
})
test('model uses all four parts, respects user recipe priority and clears stale previews', () => {
  const input = '탁구 시합 중인데 먼저 11점 내는 사람이 이겨. 몇 점 차인지도 궁금해'
  const p = inferGraph(input)
  assert.equal(p.graph.numbers.goal, 11)
  for (const k of ['state', 'condition', 'calculation', 'action']) assert.ok(p.graph[k].length)
  const prior = { planner: () => null, interimPlanner: () => null }
  const route = withTransformer(prior),
    base = Object.freeze([])
  const draft = route.interimPlanner(input, base)
  assert.equal(draft, route.planner(input, base))
  assert.deepEqual(proposalFor(draft).graph, p.graph)
  route.interimPlanner(input, base)
  assert.equal(route.planner('타이머', base), null)
  route.disableForRecipes(true)
  assert.equal(route.planner(input, base), null)
})
