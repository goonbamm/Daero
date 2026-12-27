import assert from 'node:assert/strict'
import test from 'node:test'
import { compileOutline } from '../public/outline.js'
import { check } from '../research/purpose/diagnose.js'
import { replay } from '../research/purpose/exercise.js'
import { corpora } from '../research/purpose/decoder.js'

const goal = { group: 'unframed', task: 'u16' }
test('the model workload omits every field except the request and a collector identifier', () => {
  assert.equal(corpora.situations.length, 16)
  for (const row of corpora.situations) assert.deepEqual(Object.keys(row), ['id', 'request'])
})

test('the situation probe requires a changing winner and replays the interactions', () => {
  const source = compileOutline('종류 | by 종류 | count | desc count', '관찰')
  const result = check(goal, source)
  assert.ok(result.passed, result.reason)
  assert.deepEqual(replay(goal, result.trace), result.trace.at(-1)[1])
  assert.equal(
    check(goal, compileOutline('종류 | by 종류 | count | asc count', '관찰')).passed,
    false
  )
  assert.equal(check(goal, compileOutline('종류', '관찰')).passed, false)
  assert.equal(check({ ...goal, task: 'u08' }, source).passed, false)
})
