// Verify all proposed passes on fresh machines, using the prewritten
// one-tap criterion. No method identities are used in the decision.
import { createMachine } from '../../public/program.js'
import { judgments } from './blind/review.mjs'
import { read, lines, save, jsonl } from './blind/common.mjs'
import assert from 'node:assert/strict'
const get = (name) => read(new URL('results/free/' + name + '.jsonl', import.meta.url))
const packet = lines(get('review'))
const a = judgments(packet, get('first')),
  b = judgments(packet, get('second'))
const decisions = [],
  checks = []
for (const { key, specs, success } of packet) {
  const x = a.get(key),
    y = b.get(key)
  if (!x.pass && !y.pass) {
    decisions.push(x)
    continue
  }
  assert.match(success, /한 번 누를 때마다 단 수가 1씩/)
  const app = createMachine(specs[0].source)
  const value = () => app.view.find((r) => r.kind === 'show').value
  const trace = [value()]
  function press(btn) {
    assert(app.press(btn))
    trace.push(value())
  }
  if (x.pass !== y.pass) {
    press('저장')
    press('저장')
    press('삭제')
    assert.deepEqual(trace, [0, 0, 0, 0])
    app.reset()
    app.set('뺄수', 1)
    press('저장')
    press('저장')
    press('삭제')
    assert.deepEqual(trace.slice(-3), [1, 2, 1])
    decisions.push({
      key,
      pass: false,
      reason:
        '기본 상태에서 저장 두 번, 삭제 한 번을 눌러도 0이다. 뺄수에 1을 미리 넣는 우회가 필요하다.',
    })
  } else {
    press('한 번 추가')
    press('한 번 추가')
    press('한 번 빼기')
    assert.deepEqual(trace, [0, 1, 2, 1])
    assert(app.undo())
    trace.push(value())
    press('한 번 빼기')
    assert.deepEqual(trace, [0, 1, 2, 1, 2, 1])
    decisions.push(x)
  }
  checks.push({ key, first: x.pass, second: y.pass, trace })
}
save(process.argv[2], jsonl(decisions))
console.log(checks)
