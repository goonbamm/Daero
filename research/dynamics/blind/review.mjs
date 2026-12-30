// Only post-inference processes import this module.
import assert from 'node:assert/strict'
import { lines, nonempty } from './common.mjs'

export function reviewPacket({ rows, masked }, raw) {
  const byId = new Map(rows.map((r) => [r.id, r.text]))
  const criteria = new Map()
  for (const item of lines(raw)) {
    assert.deepEqual(Object.keys(item).sort(), ['id', 'success', 'text'])
    const { id, text, success } = item
    assert(byId.has(id) && byId.get(id) === text, 'Mismatched criterion for ' + id)
    assert(!criteria.has(text) && nonempty(success), 'Duplicate or empty criterion for ' + id)
    criteria.set(text, success)
  }
  assert.equal(criteria.size, rows.length, 'Missing criteria')
  return masked.map(({ key, text, specs }) => ({ key, text, success: criteria.get(text), specs }))
}

export function judgments(packet, raw) {
  const reviews = new Map()
  for (const row of lines(raw)) {
    assert.deepEqual(Object.keys(row).sort(), ['key', 'pass', 'reason'])
    assert(typeof row.pass === 'boolean' && nonempty(row.reason), 'Invalid judgment for ' + row.key)
    assert(!reviews.has(row.key), 'Duplicate judgment for ' + row.key)
    reviews.set(row.key, row)
  }
  assert.deepEqual(
    [...reviews.keys()].sort(),
    packet.map((r) => r.key).sort(),
    'Missing or extra reviews'
  )
  return reviews
}
