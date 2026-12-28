import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { createMachine } from '../../public/program.js'
import { inferWiring, withTransformer } from '../../public/wiring.js'
import { graphSignatures } from './novelty.mjs'

test('deployed weights solve the published per-entry cap regression before grouping', () => {
  const text = JSON.parse(
    readFileSync(new URL('../decomposition/held.json', import.meta.url))
  ).find((x) => x.id === 'H03').text
  const p = inferWiring(text)
  const vm = createMachine(p.source)
  const field = p.nodes.find((x) => x.op === 'input').unit
  for (const [key, n] of [
    ['걷기', 45],
    ['걷기', 20],
    ['수영', 35],
  ]) {
    assert(vm.set('분류', key))
    assert(vm.set(field, n))
    assert(vm.press('추가'))
  }
  assert.deepEqual(vm.view.find((x) => x.label === '분류별 집계').value, [
    ['걷기', 50],
    ['수영', 30],
  ])
})
test('invalid, truncated, unsafe and unsupported input returns to normal routing', () => {
  for (const s of [
    null,
    '',
    '1+2',
    '가격 -30원',
    '2만원의 할인',
    '가 '.repeat(49),
    '알람을 맞춰 줘',
    '비밀번호를 저장해 줘',
    '코드;입력',
  ])
    assert.equal(inferWiring(s), null)
  const legacy = () => ['ordinary']
  const wrapper = withTransformer({ planner: legacy, interimPlanner: legacy })
  wrapper.disableForRecipes(true)
  assert.deepEqual(wrapper.planner('금액별로 평균을 구하고 싶어', []), ['ordinary'])
})
test('structural key distinguishes changed inputs with identical operators', () => {
  const n = (op, ...args) => ({ op, args, scope: 'row' })
  const xs = [n('input'), n('param'), n('lo', 0, 1), n('sum', 2)]
  const ys = [...xs.slice(0, 3), n('sum', 0)]
  assert.equal(graphSignatures(xs).logic, graphSignatures(ys).logic)
  assert.notEqual(graphSignatures(xs).structure, graphSignatures(ys).structure)
})
