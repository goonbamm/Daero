// Audit the 40 exposed recordings separately from the 40 new pairs.
// Keep original rows, transcripts and failures in the denominator.
import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import assert from 'node:assert/strict'
import { audit, pass, saved } from './audit.js'
import { hash } from './source.js'
import { unpack } from './codec.js'
import { lines, manifest } from './selection.js'
import { followup } from './next-speech.js'
import { headHash } from './ear-check.js'
import { transcript } from './speech.js'
import { voiceCheck } from './voice-check.js'

export const locked = '0d936e15923c4a39447a5dbf7085c4ff32c82694'
export const artifactHash = '02568049dbfcafee009b5095e7101c4442683374143c8d0ab68d12fb2ba65670'
export const stored = dirname(saved)
const read = (p) => readFileSync(p, 'utf8')
const parse = (p) => read(p).trim().split('\n').map(JSON.parse)
const sha = /^[0-9a-f]{64}$/
const monotone = (items, name) =>
  items.every(
    (r, i) => Number.isFinite(r[name]) && r[name] >= 0 && (!i || items[i - 1][name] <= r[name])
  )
const limit = { end: 0, quarter: 250, two: 2000, final: Infinity }
export const by = (r, phase) => r.ready !== null && r.ready <= limit[phase]
export const phases = Object.keys(limit)
export const count = (rows, fn) => rows.filter(fn).length

function load(path, assisted, paired, release) {
  const [meta, ...items] = parse(path)
  assert.equal(meta.kind, 'speech')
  assert.equal(meta.synthetic, true)
  assert.equal(typeof meta.version, 'string')
  assert.ok(meta.cpu)
  assert.equal(items.length, 40)
  assert.equal(meta.samples, items.length)
  assert.equal(new Set(items.map((r) => r.id)).size, items.length)
  assert.equal(new Set(items.map((r) => r.wav)).size, items.length)
  assert.deepEqual(meta.models, ['zip-stream', 'zip-batch'])
  assert.equal(meta.head, assisted ? headHash() : undefined)
  assert.equal(meta.order, paired ? 'alternate-pairs' : undefined)
  if (release) assert.equal(meta.artifact, artifactHash)
  return { meta, items }
}

export function checkEvents(record, assisted) {
  const { events, frames } = record
  assert.ok(monotone(events, 'time'))
  assert.ok(monotone(frames, 'at'))
  for (const [i, e] of events.entries()) {
    assert.equal(typeof e.raw, 'string')
    assert.ok(e.raw.length <= 2000)
    assert.equal(typeof e.final, 'boolean')
    if (e.final) assert.equal(i, events.length - 1)
    if (assisted) {
      assert.equal(typeof e.assisted, 'boolean')
      assert.equal(typeof e.words, 'string')
      assert.ok(e.words.length <= 2000)
      if (!e.assisted) assert.equal(e.words, '')
    } else {
      assert.equal(e.assisted, undefined)
      assert.equal(e.words, undefined)
    }
  }
  if (record.error) return
  assert.equal(events.at(-1)?.final, true)
  assert.ok(frames.length > 0)
  assert.ok(record.done >= events.at(-1).time)
  assert.ok(frames.at(-1).at >= events.at(-1).time)
  // A held preview may still be displayed on a streaming word update.
  // It must nevertheless have arrived through the speech channel already.
  const available = new Set()
  let next = 0
  for (const frame of frames) {
    while (next < events.length && events[next].time <= frame.at) {
      available.add(transcript(events[next++].raw).trim())
    }
    assert.ok(available.has(frame.text), 'Display preceded recognition for ' + record.id)
  }
}

export function evaluateArm(arm, group, weights, assisted, waveDir) {
  const { samples, subset } = group
  assert.equal(samples.length, arm.items.length)
  assert.equal(subset.length, samples.length)
  return arm.items.map((r, i) => {
    assert.equal(samples[i].id, r.id)
    assert.equal(r.id, subset[i].id)
    assert.equal(r.speaker, samples[i].speaker)
    assert.equal(r.first, arm.meta.order ? Math.floor(i / 2) % 2 === Number(assisted) : undefined)
    assert.match(r.wav, sha)
    assert.ok(Number.isInteger(r.duration) && r.duration > 0)
    if (waveDir) {
      const path = join(waveDir, r.id + '-' + r.speaker + '.wav')
      assert.equal(r.wav, hash(readFileSync(path)))
    }
    checkEvents(r, assisted)
    const result = voiceCheck(subset[i], r, weights)
    const end = Math.min(r.duration, r.ended ?? Infinity)
    assert.ok(end > 0)
    const event = r.events.at(-1)
    return {
      ...result,
      used: !!event?.assisted,
      end,
      done: r.error ? null : Math.round(10 * (r.done - end)) / 10,
      raw: r.events.at(-1)?.raw ?? '',
      words: event?.words ?? '',
      frames: r.frames,
      duration: r.duration,
      wav: r.wav,
      first: r.first,
    }
  })
}

export function pair(group, ordinary, numeric) {
  return group.subset.map((r, i) => {
    const a = ordinary[i],
      b = numeric[i]
    assert.equal(a.wav, b.wav)
    assert.equal(a.duration, b.duration)
    assert.equal(a.first === undefined, b.first === undefined)
    if (a.first !== undefined) assert.notEqual(a.first, b.first)
    return { row: r, typed: pass(r), speaker: group.samples[i].speaker, ordinary: a, numeric: b }
  })
}

export function compare({
  folder = stored,
  data,
  firstWav,
  nextWav,
  release = folder === stored,
} = {}) {
  const { rows, subset } = audit(saved, data, true)
  const first = { subset, samples: manifest(rows) }
  const next = followup(rows)
  assert.equal(read(saved + '-speech.jsonl'), lines(first.samples))
  assert.equal(read(join(stored, 'ear-next.jsonl')), lines(next.samples))
  assert.equal(headHash(), '1543cae25f21c76e7f4914195ca7aca9969968067d4193d82682fec3e187ca21')
  const ws = unpack(readFileSync(new URL('weights.bin', import.meta.url)))
  const base = load(saved + '-voice.jsonl', false, false, false)
  const repeat = load(join(folder, 'ear-repeat.jsonl'), true, false, release)
  const a = load(join(folder, 'ear-ordinary.jsonl'), false, true, release)
  const b = load(join(folder, 'ear-numeric.jsonl'), true, true, release)
  for (const key of ['cpu', 'version', 'artifact']) {
    assert.equal(a.meta[key], b.meta[key])
    assert.equal(repeat.meta[key], b.meta[key])
  }
  const replay = pair(
    first,
    evaluateArm(base, first, ws, false, firstWav),
    evaluateArm(repeat, first, ws, true, firstWav)
  )
  const fresh = pair(
    next,
    evaluateArm(a, next, ws, false, nextWav),
    evaluateArm(b, next, ws, true, nextWav)
  )
  assert.equal(new Set([...fresh, ...replay].map((r) => r.ordinary.wav)).size, 80)
  return { replay, fresh, base: base.meta, live: b.meta }
}

export function changes(set, criterion) {
  const gained = set.filter((r) => !criterion(r.ordinary) && criterion(r.numeric))
  const lost = set.filter((r) => criterion(r.ordinary) && !criterion(r.numeric))
  const both = count(set, (r) => criterion(r.ordinary) && criterion(r.numeric))
  return { gained, lost, both, neither: set.length - gained.length - lost.length - both }
}

export function metrics(set, method) {
  const readings = set.map((r) => r[method])
  const terminal = readings
    .map((r) => r.done)
    .filter(Number.isFinite)
    .sort((a, b) => a - b)
  const percentile = (p) => terminal[Math.ceil(p * terminal.length) - 1] ?? null
  return {
    n: set.length,
    numbers: count(readings, (r) => r.numberMatch),
    ...Object.fromEntries(phases.map((k) => [k, count(readings, (r) => by(r, k))])),
    edits: readings.reduce((sum, r) => sum + r.edits, 0),
    used: count(readings, (r) => r.used),
    recogErrors: count(readings, (r) => r.reason === 'recognizer'),
    median: percentile(0.5),
    p95: percentile(0.95),
  }
}
