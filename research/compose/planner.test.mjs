import test from 'node:test'
import assert from 'node:assert/strict'
import { createCompose } from './planner.mjs'
import { label } from './tag.mjs'
import { grades } from '../execute/traces.mjs'
const plan = createCompose()
test('a new subject and a new group maximum use the same role structure', () => {
  for (const who of ['학생', '참가자']) {
    const text = who + ' 이름과 거리를 적을게. ' + who + '마다 가장 멀리 뛴 기록이 궁금해.'
    const a = plan.inspect(text)
    assert.equal(a.path, 'record')
    assert.equal(a.contract.groupName, who)
    assert.equal(a.contract.reduce, 'high')
    assert.ok(a.tags.some((x) => x.tag === 'HIGH'))
    assert.ok(
      grades(a.specs[0].source, {
        fields: [
          ['text', who],
          ['num', '거리'],
        ],
        output: 'table',
        rows: [
          ['a', 12],
          ['b', 5],
          ['a', 3],
          ['b', 8],
        ],
        expected: [
          [['a', 12]],
          [
            ['a', 12],
            ['b', 5],
          ],
          [
            ['a', 12],
            ['b', 5],
          ],
          [
            ['a', 12],
            ['b', 8],
          ],
        ],
      }).hit
    )
  }
})
test('an event amount is not a threshold', () => {
  const a = plan.inspect('한 잔 마실 때마다 버튼을 눌러 800원씩 절약한 걸 기록할래')
  assert.equal(a.path, 'action')
  assert.match(a.specs[0].source, /횟수\*800/)
})
test('a new text has no state from prior calls and span indices address code points', () => {
  const text = '🍑 학생마다 거리를 적고 평균을 보여 줘'
  const before = label(text)
  plan('단어와 뜻을 적어 두고 퀴즈 풀래')
  assert.deepEqual(before, label(text))
  for (const t of before.spans)
    assert.equal(Array.from(text).slice(t.start, t.end).join(''), t.text)
})
test('bounded request and unsupported devices', () => {
  for (const s of ['x'.repeat(513), '카메라로 보면서 기록해 줘', '']) assert.equal(plan(s), null)
})
