import test from 'node:test'
import assert from 'node:assert/strict'
import { Endpoint } from '../../web/endpoint.js'

// Exercise every possible position of the last loud frame in each 80 ms
// packet, including the last packet that permits auto-stop within 14 s.
test('first automatic trigger locates the final above-threshold 20 ms frame', () => {
  const pcm = Array.from({ length: 5 }, (_, active) => {
    const x = new DataView(new ArrayBuffer(2560))
    for (let i = 0; i < 320 * active; i++)
      x.setInt16(i * 2, Math.round(4500 * Math.sin((2 * Math.PI * i) / 64)), true)
    return x.buffer
  })
  for (let last = 4; last <= 155; last++) {
    for (let residue = 1; residue <= 4; residue++) {
      const detector = new Endpoint()
      let k = 0
      while (++k <= 175) {
        // A near-stop, then resumed speech, also resets the counter.
        const active = k === last ? residue : k < last && (k <= 3 || k % 19 === 0) ? 4 : 0
        if (detector.accept(pcm[active])) break
      }
      assert.equal(k - 20, last)
      assert.equal(detector.quiet, 84 - residue)
    }
  }
})
