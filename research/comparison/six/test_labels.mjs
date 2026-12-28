import { strict as assert } from 'node:assert'
import { test } from 'node:test'
import { mountable } from '../score.js'
import { quoted } from './labels.mjs'

const input =
  'root = Stack([Field("높이(μm)",$a),Field("바닥(㎡)",$b),Result("부피?", $a*$b)])\n$a=1\n$b=1'

test('a diagnostic lets units through in captions and keeps the original bytes', () => {
  assert.throws(() => mountable('openui', input))
  assert.deepEqual(quoted(input), { arm: 'openui', source: input })
  const three = input.replace('Result(', 'Field("두께(㎜)",$c),Result(') + '\n$c=1'
  assert.equal(quoted(three), null)
  assert.equal(quoted(three, true)?.source, three)
  assert.equal(quoted(input, true), null)
})
test('all new characters stay inside unescaped, bounded labels', () => {
  for (const raw of [
    input + '?',
    input.replace('"부피?"', '"부피\\\"?"'),
    input.replace('μm', '\\n'),
    input.replace('높이', '<b>'),
    input.replace('높이', '가'.repeat(161)),
    input.replace('$a*$b', '$a*㎡'),
    input.replace('$a*$b', 'extra($b)'),
    input.replace('$a=1', 'z=3'),
    input.replace('"바닥(㎡)"', '"바닥" + "㎡"'),
    input + '\n' + ' '.repeat(4096),
    null,
  ])
    assert.equal(quoted(raw), null)
})
