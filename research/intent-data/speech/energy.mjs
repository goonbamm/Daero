// A waveform check, not a speech detector. Discard incomplete 20 ms tails.
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { sha, lines, save } from '../catalog.mjs'
import { jsonl } from '../export.mjs'
const [dir, audio] = process.argv.slice(2)
const limits = jsonl(dir, 'limits.jsonl')
const result = limits.map(({ id, sha256, stop, delta }) => {
  const pcm = readFileSync(join(audio, id + '.wav')).subarray(44)
  assert.equal(sha(pcm), sha256)
  const above = { minus50: 0, minus40: 0, minus30: 0 }
  for (let start = stop * 32; start + 640 <= pcm.length; start += 640) {
    let energy = 0
    for (let offset = 0; offset < 640; offset += 2)
      energy += (pcm.readInt16LE(start + offset) / 32768) ** 2
    const db = 10 * Math.log10(energy / 320)
    if (db > -50) above.minus50 += 20
    if (db > -40) above.minus40 += 20
    if (db > -30) above.minus30 += 20
  }
  return { id, clipped: delta < 0, beyondStopMs: above }
})
save(dir, 'energy.jsonl', lines(result))
console.log(
  'tails over -40dBFS (ms)',
  result.filter((x) => x.clipped).map((x) => x.beyondStopMs.minus40)
)
