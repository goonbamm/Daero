// Developer checks only. Explicitly excluded subject/operator combinations.
import { decode, tinyPlan } from '../../public/tiny.js'
import model from '../../public/tiny-weights.js'
import { createMachine } from '../../public/program.js'
import assert from 'node:assert/strict'
console.log(
  'Parameters',
  model.weights.reduce((n, [shape]) => n + shape.reduce((a, b) => a * b), 0)
)
for (const name of ['기온', '독서량']) {
  const text = name + ' 합계와 최댓값'
  const source = decode(text)?.source
  console.log(text, source)
  const machine = createMachine(source)
  for (const v of [9, 4]) {
    machine.set(name, v)
    assert.ok(machine.press('기록'))
  }
  assert.equal(machine.view.find((f) => f.label === '합계').value, 13)
  assert.equal(machine.view.find((f) => f.label === '최대').value, 9)
}
assert.equal(tinyPlan(''), null)
assert.equal(tinyPlan('비밀번호를 랜덤으로 뽑기'), null)
assert.equal(tinyPlan('다'.repeat(181)), null)
const quiz = tinyPlan('외워야 하는 단어가 많아서 스스로 퀴즈를 내 보고 싶어')
assert.ok(quiz)
const vm = createMachine(quiz[0].source)
vm.set('문제', '인사')
vm.set('정답', 'hello')
assert.ok(vm.press('추가'))
assert.equal(vm.view.find((f) => f.label === '답').value, '')
assert.ok(vm.press('확인'))
assert.equal(vm.view.find((f) => f.label === '답').value, 'hello')
