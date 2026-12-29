// Local synthetic development and previously scored requests only.
// Measure a real capture trigger, including fixed 80 ms quantization.
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { createHash } from 'node:crypto'
import { Endpoint } from '../web/endpoint.js'

const [manifest, folder, task] = process.argv.slice(2)
assert(['development', 'check', 'diagnose'].includes(task))
const items = readFileSync(manifest, 'utf8')
  .trim()
  .split('\n')
  .map((line) => JSON.parse(line))
assert.equal(items.length, task === 'development' ? 144 : 180)
const pauses =
  task === 'check'
    ? [new Endpoint().pause * 20]
    : task === 'diagnose'
      ? [960, 1120, 1280, 1440, 1600]
      : [320, 480, 640, 720, 800, 880, 960]
const hash = (b) => createHash('sha256').update(b).digest('hex')
function signal(index, original, condition) {
  const duration = original.length / 32
  const lead = 320 + (index % 5) * 80
  const extra = condition === 'pause' ? 320 : 0
  const cut = Math.floor(original.length / 4) * 2
  const end = duration + lead + extra
  const pcm = Buffer.alloc(14 * 32000)
  original.copy(pcm, lead * 32, 0, cut)
  original.copy(pcm, (lead + extra) * 32 + cut, cut)
  assert(end + 1000 < 14000)
  if (condition === 'noise') {
    // 12 dB quieter speech + a stationary uniform noise floor near -48 dBFS.
    let state = (index + 40117) >>> 0
    for (let i = 0; i < pcm.length; i += 2) {
      state = (Math.imul(1664525, state) + 1013904223) >>> 0
      const noise = (state / 2 ** 32 - 0.5) * 452
      pcm.writeInt16LE(Math.round(pcm.readInt16LE(i) / 4 + noise), i)
    }
  }
  const events = pauses.map((ms) => new Endpoint(ms))
  const stops = events.map(() => null)
  for (let start = 0; start < pcm.length && stops.some((x) => !x); start += 2560) {
    const block = pcm.buffer.slice(pcm.byteOffset + start, pcm.byteOffset + start + 2560)
    for (const [k, gate] of events.entries()) {
      if (!stops[k] && gate.accept(block)) stops[k] = (start + 2560) / 32
    }
  }
  return { lead, extra, end, stops }
}
const records = items.map(({ id }, i) => {
  const bytes = readFileSync(join(folder, id + '.wav'))
  assert.equal(bytes.toString('ascii', 36, 40), 'data')
  assert.equal(bytes.readUInt32LE(24), 16000)
  assert.equal(bytes.readUInt16LE(22), 1)
  assert.equal(bytes.readUInt16LE(34), 16)
  assert.equal(bytes.readUInt32LE(40), bytes.length - 44)
  const raw = bytes.subarray(44)
  const results = Object.fromEntries(['clean', 'noise', 'pause'].map((k) => [k, signal(i, raw, k)]))
  return { id, pcm: hash(raw), ...results }
})
const quantile = (arr, q) =>
  arr.length ? Math.round(arr[Math.ceil(arr.length * q) - 1] * 100) / 100 : null
const summary = pauses.map((ms, i) => {
  const out = { ms }
  for (const condition of ['clean', 'noise', 'pause']) {
    const times = records
      .map((r) => r[condition])
      .map((r) => (r.stops[i] === null ? null : r.stops[i] - r.end))
    const valid = times.filter((t) => t !== null && t >= 0).sort((a, b) => a - b)
    out[condition] = {
      early: times.filter((t) => t !== null && t < 0).length,
      complete: valid.length,
      missing: times.filter((t) => t === null).length,
      p50: quantile(valid, 0.5),
      p95: quantile(valid, 0.95),
    }
  }
  return out
})
console.log(JSON.stringify({ task, n: records.length, summary, records }, null, 2))
