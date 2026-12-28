// Untimed model-only arm. Use the same bounded VM and same example entries.
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { createMachine } from '../../public/program.js'
import { tinyPlan } from '../../public/tiny.js'
const read = (name) => JSON.parse(readFileSync(new URL(name, import.meta.url)))
const goals = read('goals.json')
const rows = read('alone.json')
const steps = read('steps.json')
for (const row of rows) {
  assert.equal(tinyPlan(goals[row.i - 1].text)?.[0].source ?? null, row.source)
}
assert.deepEqual(
  rows.filter((r) => r.source).map((r) => r.i),
  [2, 4, 5, 16, 19, 24]
)
for (const i of [4, 5, 16]) {
  const vm = createMachine(rows[i - 1].source)
  const expected = steps
    .find((s) => s.i === i)
    .actions.filter((a) => a[0] === 'check')
    .map((a) => a[1])
  for (const entry of expected) {
    vm.set('항목', entry)
    assert.ok(vm.press('추가'))
  }
  assert.deepEqual(vm.view.find((v) => v.kind === 'list').value, expected)
  console.log(i, expected)
}
