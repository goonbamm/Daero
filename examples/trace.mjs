// From the repository root, run node examples/trace.mjs with Node.js 22+.
import assert from 'node:assert/strict'
import { createMachine, createSession } from 'realtime-genapp'
import { createIntentPlanner } from 'realtime-genapp/intent'

// Each update replaces the whole transcript, just as speech recognition does.
const turn = createSession(createIntentPlanner()).begin()
const draft = '재질이 유리인 컵만 제작자별로 두께 평균'
const goal = draft + '이랑 무게 최댓값을 보고 싶어'
console.log('Preview', turn.preview(draft).design.outline)
const { phase, design, committed } = turn.commit(goal)
assert.equal(phase, 'committed')
console.log('Final', design.outline)

// Run the same generated program that the browser renderer receives.
const app = createMachine(committed[0].source)
for (const row of [
  { 제작자: '하린', 재질: '유리', 두께: 3, 무게: 240 },
  { 제작자: '도윤', 재질: '도자기', 두께: 6, 무게: 280 },
  { 제작자: '하린', 재질: '유리', 두께: 2, 무게: 215 },
]) {
  for (const [field, value] of Object.entries(row)) app.set(field, value)
  assert.ok(app.press('추가'))
}

// Changing the filter recomputes the table from the same three observations.
function showTable() {
  const { headers, value } = app.view.find((part) => part.kind === 'table')
  console.log(app.read('일치_재질'), headers, value)
  return value
}
assert.deepEqual(showTable(), [['하린', 2.5, 240]])
app.set('일치_재질', '도자기')
assert.deepEqual(showTable(), [['도윤', 6, 280]])
