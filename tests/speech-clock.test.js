import assert from 'node:assert/strict'
import test from 'node:test'
import { speechClock, lastSignal } from '../public/speech-clock.js'

function block(value = 0, idx = 1279) {
  const samples = new ArrayBuffer(2560)
  new DataView(samples).setInt16(idx * 2, value, true)
  return samples
}

test('last signal is relative to capture of the PCM packet, ignoring trailing quiet', () => {
  assert.equal(lastSignal(block(), 501), null)
  assert.equal(lastSignal(block(327), 501), null)
  assert.equal(lastSignal(block(-328, 639), 501), 461)
  assert.equal(lastSignal(block(328), 501), 501)
})

function harness() {
  let time = 0
  const frames = []
  const results = []
  const root = { allowed: true, querySelector: () => root.allowed }
  const clock = speechClock(
    root,
    (value) => results.push(value),
    () => time,
    (fn) => frames.push(fn)
  )
  const at = (t) => {
    time = t
    for (const fn of frames.splice(0)) fn()
  }
  const show = (source, final = false) =>
    clock.show(source ? [{ type: 'program', source }] : null, final)
  return { clock, at, results, root, show }
}
const a = 'app A\nnum cost = 4',
  b = 'app Longer title\nnum cost = 4'
test('a stable executable proposal survives a changed title and displays timing only on commit', () => {
  const { at, clock, results, show } = harness()
  show(a)
  at(120)
  at(550)
  clock.block(block(900))
  at(700)
  clock.block(block())
  clock.confirm()
  at(705)
  clock.block(block(1200))
  assert.deepEqual(results, [])
  show(b, true)
  at(722)
  assert.deepEqual(results, [{ first: -430, stable: -430, confirmed: 150 }])
  assert.ok(Object.isFrozen(results[0]))
})
test('a superseded frame, withdrawn draft and changed rule restart the right clock', () => {
  const { at, root, clock, results, show } = harness()
  show(a)
  show(null)
  at(31)
  show(a)
  root.allowed = false
  at(62)
  root.allowed = true
  show(b)
  at(90)
  show(null)
  at(105)
  clock.block(block(900))
  at(255)
  clock.confirm()
  show(a)
  at(500)
  show(a + '\nshow tax = cost*.1', true)
  at(590)
  assert.deepEqual(results, [{ first: -15, stable: 485, confirmed: 150 }])
})
test('no signal, no interactive control and unsupported responses never create a latency', () => {
  const { at, clock, results, show } = harness()
  clock.block(block())
  clock.confirm()
  show(a, true)
  at(50)
  assert.deepEqual(results, [])
  const h = harness()
  h.clock.block(block(400))
  h.clock.confirm()
  h.root.allowed = false
  h.show(a, true)
  h.at(100)
  h.clock.show([{ type: 'notes' }], true)
  h.at(200)
  assert.deepEqual(h.results, [])
})
