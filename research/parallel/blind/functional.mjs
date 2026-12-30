// Independent post-score verification of the only suggested counter workflow.
// The manually entered constant and opaque captions matter when interpreting it.
import { createMachine } from '../../../public/program.js'
import { readFileSync } from 'node:fs'
import assert from 'node:assert/strict'
const lines = readFileSync(process.argv[2] + '/masked.jsonl', 'utf8')
  .trim()
  .split('\n')
  .map(JSON.parse)
const { specs } = lines.find((r) => r.key === '04f05d33539c537e')
const vm = createMachine(specs[0].source)
const check = (expected) =>
  assert.deepEqual(vm.view.find((n) => n.kind === 'table').value, expected)
vm.set('어디까지', '목도리')
vm.set('값', 1)
vm.set('비교값', 0)
assert(vm.press(3))
check([['목도리', 1]])
assert(vm.press(3))
check([['목도리', 2]])
vm.set('어디까지', '가방')
assert(vm.press(3))
check([
  ['목도리', 2],
  ['가방', 1],
])
vm.set('어디까지', '목도리')
assert(vm.press(6, 0))
check([
  ['목도리', 1],
  ['가방', 1],
])
assert(vm.press(3))
check([
  ['목도리', 2],
  ['가방', 1],
])
console.log('F04 configured VM: 5 transitions verified')
