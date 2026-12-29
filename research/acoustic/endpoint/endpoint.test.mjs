import assert from 'node:assert/strict'
import test from 'node:test'
import { Endpoint } from '../web/endpoint.js'

function block(voice, dc = 0) {
  const pcm = new DataView(new ArrayBuffer(2560))
  for (let i = 0; i < 1280; i++) {
    const x = voice[Math.floor(i / 320)] ? Math.round(5800 * Math.sin((2 * Math.PI * i) / 64)) : 0
    pcm.setInt16(i * 2, x + dc, true)
  }
  return pcm.buffer
}
const silence = block([0, 0, 0, 0])
const active = block([1, 1, 1, 1])
test('Ignore silence, constant DC and a transient across the whole 14-second cap', () => {
  for (const flat of [silence, block([], 2350)]) {
    const d = new Endpoint()
    for (let i = 0; i < 175; i++) assert.equal(d.accept(i === 22 ? active : flat), false)
    assert.equal(d.armed, false)
    assert.equal(
      d.histogram.reduce((a, b) => a + b, 0),
      120
    )
  }
})
test('A pause after speech is quantized to a completed packet and latches', () => {
  const d = new Endpoint()
  for (const x of [silence, active, active]) assert.equal(d.accept(x), false)
  assert(d.armed)
  for (let i = 0; i < 19; i++) assert.equal(d.accept(silence), false)
  assert.equal(d.accept(silence), true)
  assert.equal(d.accept(active), true)
})
test('New voice inside the candidate stop packet prevents the stop', () => {
  const d = new Endpoint(180)
  for (const packet of [
    silence,
    active,
    active,
    silence,
    silence,
    block([0, 0, 0, 1]),
    silence,
    silence,
  ])
    assert.equal(d.accept(packet), false)
  assert(d.accept(silence))
})
test('No lookahead, no changes to transmitted samples and no cross-turn state', () => {
  const x = active.slice(0)
  const d = new Endpoint()
  d.accept(x)
  d.accept(x)
  assert(d.armed)
  assert.deepEqual(x, active)
  const fresh = new Endpoint()
  assert(!fresh.armed)
  assert(!fresh.accept(silence))
  assert.throws(() => fresh.accept(new ArrayBuffer(12)), RangeError)
  for (const invalid of [0, NaN, 199, 2001, Infinity])
    assert.throws(() => new Endpoint(invalid), RangeError)
})
