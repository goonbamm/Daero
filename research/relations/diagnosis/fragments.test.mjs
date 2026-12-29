import { test } from 'node:test'
import assert from 'node:assert/strict'
import { signature, cover } from './fragments.mjs'

test('operator direction, argument order and repeated parents are separate checks', () => {
  const input = [
    ['num', '수', 7],
    ['const', '', 0],
  ]
  const a = signature([...input, ['sub', '', 0, 1]])
  const b = signature([...input, ['sub', '', 1, 0]])
  assert.deepEqual(a.links, b.links)
  assert.notDeepEqual(a.local, b.local)
  const other = [
    ['num', '거리', 3],
    ['num', '분', 2],
  ]
  const c = signature([...other, ['sub', '', 1, 0]])
  const d = signature([...other, ['sub', '', 0, 0]])
  assert.deepEqual(c.links, d.links)
  assert.notDeepEqual(c.local, d.local)
  assert.deepEqual(
    c,
    signature([
      ['num', '값', 18],
      ['num', '양', 0],
      ['sub', '', 1, 0],
      ['show', '답', 2],
    ])
  )
  assert.notEqual(c.id, signature([...other, ['sub', '', 1, 0], ['show', '답', 2]], true).id)
  assert.deepEqual(signature([...input, ['show', '답', 0], ['sub', '', 0, 1]]), a)
})
test('minimum number of supporting shapes agrees with brute force on all three-feature banks', () => {
  const keys = ['x', 'y', 'z']
  const terms = (mask) => keys.filter((_, i) => mask & (1 << i))
  for (let h = 0; h < 128; h++) {
    const bank = Array.from({ length: 7 }, (_, i) => ({ id: i, local: terms(i + 1) })).filter(
      ({ id }) => h & (1 << id)
    )
    for (let query = 1; query <= 7; query++) {
      const want = terms(query)
      let min = Infinity
      for (let i = 0; i < 1 << bank.length; i++) {
        const rows = bank.filter((_, j) => i & (1 << j))
        if (rows.length >= min) continue
        if (want.every((term) => rows.some((row) => row.local.includes(term)))) min = rows.length
      }
      assert.equal(cover(want, bank)?.length ?? Infinity, min)
    }
  }
})
