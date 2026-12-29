import { test } from 'node:test'
import assert from 'node:assert/strict'
import { align } from './align.mjs'

test('the last actual sample determines the packet, including exact packet boundaries', () => {
  // Deterministic non-periodic PCM16, distinct from all speech fixtures.
  const raw = Buffer.alloc(2 * 32000)
  let seed = 4827
  for (let i = 0; i < raw.length; i += 2) {
    seed = (seed * 16807) % 2147483647
    raw.writeInt16LE((seed % 32001) - 16000, i)
  }
  for (const samples of [6399, 6400, 6401]) {
    const feed = Buffer.concat([Buffer.alloc(samples * 2), raw, Buffer.alloc(8192)])
    const { offset, endPacket, correlation } = align(raw, feed)
    assert.equal(offset, samples)
    assert.equal(endPacket, samples <= 6400 ? 30 : 31)
    assert.equal(correlation, 1)
    assert.equal(align(raw, feed.subarray(0, (samples + 31999) * 2)).endPacket, null)
  }
  assert.equal(align(raw, Buffer.alloc(raw.length * 2)).endPacket, null)
})
