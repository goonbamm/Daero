// AFTER scoring only. Hand-supplied meanings are not accessible to the model,
// server, or grading harness. These probes do not add any benchmark successes.
import assert from 'node:assert/strict'
import { createMachine } from '../../public/program.js'
import { repair } from '../guard/planner.mjs'
import { inspectPacket } from '../guard/verify.mjs'
import { grades } from '../execute/traces.mjs'
import { read, lines } from './blind/common.mjs'
const file = (name) => read(new URL('results/' + name, import.meta.url))
const offer = (set, id) => JSON.parse(file(set + '/capture.json')).answers[id].semantic[0].source
const afterTwo = (source, field) => {
  const m = createMachine(source)
  const current = () => m.view.find((v) => v.kind === 'show').value
  const submit = () => {
    if (field) m.set(field, 4800)
    assert(m.press(m.view.find((v) => v.kind === 'button').id))
    return current()
  }
  const first = submit(),
    second = submit()
  assert(m.undo())
  return [first, second, current(), submit()]
}
const savings = `app 커피 절약
state 잔수 = 0
button 한 잔 추가 => 잔수 = 잔수+1
show 누적 절약액 = 잔수*4800`
const observed = afterTwo(offer('free', 'F02'), '금액')
const specified = afterTwo(savings)
assert.deepEqual(observed, [0, 0, 0, 0])
assert.deepEqual(specified, [4800, 9600, 4800, 9600])
const item = lines(file('prompts/records.jsonl')).find((x) => x.id === 'R05')
const inferred = lines(file('decisions.jsonl')).find((x) => x.id === item.id).semantic.contract
const manual = {
  ...inferred,
  numbers: 1,
  operands: ['거리'],
  map: 'x',
  reduce: 'high',
  group: true,
  groupName: '학생',
}
function probe(contract) {
  const plan = repair(item.text, contract)
  const issues = inspectPacket(plan.packet, contract)
  const { hit, checked, reason } = grades(plan.source, item)
  return { issues, hit, checked, reason, source: plan.source }
}
const original = probe(inferred),
  corrected = probe(manual)
assert.equal(original.source, offer('records', item.id))
assert.deepEqual(original.issues, [])
assert.deepEqual(corrected.issues, [])
assert.equal(original.hit, false)
assert.equal(corrected.hit, true)
console.log(
  JSON.stringify({ F02: { observed, specified, savings }, R05: { original, corrected } }, null, 2)
)
