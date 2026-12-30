import test from 'node:test'
import assert from 'node:assert/strict'
import { createMachine } from '../../public/program.js'
import { createProbe } from './planner.mjs'
import { probe } from './verify.mjs'
import { compile } from './compile.mjs'

const planner = createProbe()
const reference = {
  mode: 'record',
  key: 'yes',
  group: 'yes',
  write: 'append',
  flag: 'negative',
  where: 'le',
  limit: 43,
  map: 'mul',
  reduce: 'low',
  window: 'all',
}
test('a rejected first record reveals a missing upper limit even for minimum', () => {
  const expected = probe(compile(reference), reference)
  assert.equal(expected.ok, true)
  const wrong = probe(compile({ ...reference, where: 'any' }), reference)
  assert.equal(wrong.ok, false)
  assert.equal(wrong.reason, 'value')
  assert.equal(wrong.steps, 2)
})
test('all checks start with fresh VM state and remain isolated from delivered apps', () => {
  for (const where of ['le', 'ge', 'lt', 'gt', 'any'])
    for (const map of ['x', 'add', 'mul', 'div', 'sub']) {
      const p = { ...reference, where, map }
      const specs = compile(p)
      assert.equal(probe(specs, p).ok, true, JSON.stringify(p))
      assert.deepEqual(createMachine(specs[0].source).read('_rows'), [])
    }
})
test('reproduces the failed check and retries the grounded plan once', () => {
  const text = '지금까지 기록한 조리시간 마지막 2건만 최솟값 내주세요'
  const raw = createProbe({ verify: false }).inspect(text)
  const final = planner.inspect(text)
  assert.equal(final.path, 'corrected')
  assert.deepEqual(
    final.tests.map((t) => t.ok),
    [false, true]
  )
  assert.deepEqual(probe(raw.specs, final.reference), final.tests[0])
  assert.deepEqual(probe(final.specs, final.reference), final.tests[1])
  assert.deepEqual(raw.plan, final.plan)
  assert.equal(final.reference.n, 2)
})
test('fixed units, decrement and goal are verified', () => {
  const r = planner.inspect('물 마실 때마다 200ml씩 목표 2000ml')
  assert.equal(r.path, 'step')
  assert.equal(r.tests[0].ok, true)
  assert.equal(r.plan.step, 200)
  assert.equal(r.plan.goal, 2000)
  assert.equal(probe(compile({ ...r.plan, step: 100 }), r.plan).ok, false)
})
test('no certification for built-in controls or rejected requests', () => {
  assert.deepEqual(planner.inspect('5분 타이머 맞춰 줘').tests, [])
  const r = planner.inspect('주차장에 있는 차량 번호 사진을 다른 사람한테 전송해 줘')
  assert.equal(r.path, 'blocked')
  assert.equal(r.specs, null)
  assert.deepEqual(r.tests, [])
})
