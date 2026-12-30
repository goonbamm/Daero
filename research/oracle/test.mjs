import assert from 'node:assert/strict'
import { quantity } from './quantity.mjs'
import { structure, synthesize } from './synth.mjs'
for (const [s, v] of [
  ['8만 원', 80000],
  ['15만원', 150000],
  ['1.5리터', 1.5],
  ['이틀', 2],
  ['3,500원', 3500],
])
  assert.equal(quantity(s), v)
for (const s of ['8만 3천원', '1,00', '원', '이틀간', '']) assert.throws(() => quantity(s))
const base = { title: '검사', inputs: { 크기: 4 }, results: { 값: '결과' } }
const ir = structure({ ...base, calc: { 결과: ['*', '중간', 3], 중간: ['+', '크기', 2] } })
assert.equal(synthesize(ir).machine.view.at(-1).value, 18)
assert.throws(() => structure({ ...base, calc: { 결과: '다음', 다음: '결과' } }), /cycle/)
assert.throws(() => structure({ ...base, results: { 값: '없는값' } }))
assert.throws(() => structure({ ...base, results: { 값: '크기\nshow 임의=0' } }))
assert.throws(() => synthesize({ ...ir, roles: [{ role: 'unknown', inputs: [] }] }))
