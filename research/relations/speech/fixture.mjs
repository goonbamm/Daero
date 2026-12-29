// This experiment is separate from all free-goal and sealed evaluations.
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'

export const hash = (bytes) => createHash('sha256').update(bytes).digest('hex')
export const arms = ['control', 'candidate']
export const modes = ['stream', 'original', 'recognized']
// The first undo, after recognition, tests actual preservation of the first addition.
export const steps = [17, 'undo', 17, 10, 5, 23, 'undo', 29]
export const viewport = { width: 1280, height: 880 }
const read = (name) => readFileSync(new URL(name, import.meta.url))
const files = [
  'development.json',
  'traces.jsonl',
  'fixture.mjs',
  'browser.mjs',
  'replay.mjs',
  'oracle.mjs',
  'score.mjs',
  '../../../public/program.js',
  '../../../public/expr.js',
]
export const fingerprints = () => Object.fromEntries(files.map((p) => [p, hash(read(p))]))

export function load(wavs) {
  const raw = read('development.json')
  const goals = JSON.parse(raw)
  const [header, ...lines] = read('traces.jsonl').toString().trimEnd().split('\n')
  const meta = JSON.parse(header)
  assert(meta.synthetic && meta.cohort === 'development')
  assert.equal(meta.capture, hash(read('../../flow/voice/capture.py')))
  assert.equal(meta.goals, hash(raw))
  assert.equal(goals.length, 8)
  assert.equal(new Set(goals.map((g) => g.id)).size, goals.length)
  assert.equal(meta.count, goals.length)
  assert.equal(lines.length, goals.length)
  const { block, sampleRate, tail } = meta
  assert.deepEqual([block, sampleRate, tail], [1280, 16000, 20480])
  return lines.map((line, i) => {
    const trace = JSON.parse(line)
    const { id, wav, sha256, stop, speechEnd, processedMs, decodeMs, events } = trace
    assert.equal(id, goals[i].id)
    assert.equal(wav, String(i + 1).padStart(2, '0') + '.wav')
    assert.match(sha256, /^[a-f\d]{64}$/)
    if (wavs) {
      const bytes = readFileSync(join(wavs, wav))
      assert.equal(hash(bytes), sha256)
      // The capture helper writes a canonical mono int16 wave header.
      assert.equal(bytes.readUInt32LE(24), sampleRate)
      assert.equal(bytes.length - 44, bytes.readUInt32LE(40))
      assert.equal(((bytes.length - 44) * 500) / sampleRate, speechEnd)
      assert(Math.abs(bytes.readInt16LE(bytes.length - 2)) >= 164)
    }
    assert(['endpoint', 'flush'].includes(stop))
    const duration = speechEnd + (tail * 1000) / sampleRate
    const blockMs = (block * 1000) / sampleRate
    assert(stop === 'flush' ? processedMs === duration : processedMs <= duration)
    assert.equal(decodeMs.length, Math.ceil(processedMs / blockMs))
    let clock = 0
    const ticks = decodeMs.map((cost, j) => {
      assert(Number.isFinite(cost) && cost >= 0)
      clock = Math.max(clock, Math.min((j + 1) * blockMs, processedMs)) + cost
      return clock
    })
    assert(Math.abs(ticks.at(-1) - events.at(-1)[0]) < 0.001)
    for (const [j, [at, text]] of events.entries()) {
      assert(typeof text === 'string' && (!j || events[j - 1][0] <= at))
      assert(ticks.some((t) => Math.abs(t - at) < 0.001))
    }
    return { goal: goals[i], trace, digest: hash(line) }
  })
}

export function schedule(mode, { goal, trace }) {
  if (mode === 'stream') return trace.events
  return [[0, mode === 'original' ? goal.text : trace.events.at(-1)[1]]]
}

export function* trials(items) {
  for (const [j, mode] of modes.entries()) {
    for (const [i, item] of items.entries()) {
      const first = (i + j) % 2
      for (const arm of [first, 1 - first]) yield { arm, mode, item }
    }
  }
}
