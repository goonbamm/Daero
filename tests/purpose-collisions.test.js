import test from 'node:test'
import assert from 'node:assert/strict'
import { wordingCollisions } from '../research/purpose/audit.js'

test('exclude normalized duplicates symmetrically, keep the original rows', () => {
  const earlier = [{ request: '원 두 개?' }]
  const rows = [
    { id: 'a', request: '원두개' },
    { id: 'b', request: '한 칸' },
    { id: 'c', request: '한 칸!' },
    { id: 'd', request: '두 칸!' },
  ]
  const matches = wordingCollisions(earlier, rows)
  assert.deepEqual(Object.keys(matches), ['a', 'b', 'c'])
  assert.equal(rows.length, 4)
})
