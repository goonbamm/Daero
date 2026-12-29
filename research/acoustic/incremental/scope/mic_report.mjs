// Re-grade the exact programs observed in each browser frame, offline.
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { createHash } from 'node:crypto'
import { gunzipSync } from 'node:zlib'
import { join } from 'node:path'
import { grade } from '../../grade.mjs'
import { quantile } from '../judge.mjs'
import { minCorrelation } from './align.mjs'
import { demo, modes, selected, schedule } from './sample.mjs'

const [file, directory, flag] = process.argv.slice(2)
const smoke = flag === '--smoke'
assert(flag === undefined || smoke)
const lines = (data) =>
  data
    .toString()
    .trim()
    .split('\n')
    .map((line) => JSON.parse(line))
const raw = readFileSync(file)
const [{ versions }, ...rows] = lines(file.endsWith('.gz') ? gunzipSync(raw) : raw)
const jobs = schedule(smoke ? [demo] : selected)
const originals = new Map()
if (!smoke) {
  const unpack = (path) => gunzipSync(readFileSync(join(directory, path)))
  const holdout = lines(unpack('runs.jsonl.gz'))
  const open = JSON.parse(unpack('free.json.gz')).records
  for (const trial of [...holdout, ...open]) originals.set(trial.id, trial.sha256)
  assert.equal(originals.size, 216)
}
// Never use paths from a report as arbitrary filesystem locations.
const files = [
  '../../web/app.js',
  '../../web/endpoint.js',
  '../../web/pcm.js',
  '../../web/stage.js',
  '../../serve.py',
  'microphone.mjs',
  'align.mjs',
  'sample.mjs',
  'data/holdout.jsonl',
  'data/free.jsonl',
  'model/config.json',
  '../../grade.mjs',
]
assert.deepEqual(Object.keys(versions), files)
for (const key of files) {
  const data = readFileSync(new URL(key, import.meta.url))
  assert.equal(versions[key], createHash('sha256').update(data).digest('hex'), key)
}
assert.equal(rows.length, jobs.length)
const n2 = (x) => Number(x.toFixed(2))
const cases = rows.map((row, i) => {
  const {
    doc: { id, target, split },
    mode,
  } = jobs[i]
  assert.equal(row.id, id)
  assert.equal(row.mode, mode)
  if (!smoke) assert.equal(row.original, originals.get(id))
  const { programs, frames, packets, final, stop, sent, correlation, offset, duration, endPacket } =
    row
  assert.equal(row.suppression, false)
  assert(/[a-f0-9]{64}/.test(row.captured))
  const source = (index) => {
    assert(Number.isInteger(index) && index >= -1 && index < programs.length)
    return index === -1 ? null : programs[index]
  }
  const last = packets.at(-1)
  assert.equal(last[0], sent.length * 80)
  assert.equal(last[2], true)
  assert.equal(last[1], frames.at(-1).index)
  assert(sent.length <= 175 && sent.every((x, j) => x <= stop && (!j || x >= sent[j - 1])))
  assert(row.trigger === null || (row.trigger <= sent.length && row.trigger >= 1))
  assert(stop <= final && final === frames.at(-1).at)
  const cache = new Map()
  for (const [j, [ms, index, done]] of packets.entries()) {
    assert(ms <= sent.length * 80)
    assert.equal(done, j === packets.length - 1)
    if (!done) assert.equal(ms, 480 + j * 320)
    if (!cache.has(index)) cache.set(index, grade(source(index), target).pass)
  }
  cache.set(-1, grade(null, target).pass)
  let stable = null,
    wrong = false,
    previous = -1
  for (const b of frames) {
    assert(b.at >= previous && b.at <= final)
    previous = b.at
    assert.equal(b.done, b === frames.at(-1))
    assert(cache.has(b.index))
    if (target && b.add && cache.get(b.index)) stable ??= b.at
    else stable = null
    if (!b.done && b.index >= 0 && !cache.get(b.index)) wrong = true
  }
  const pass = stable !== null
  assert(pass ? typeof row.added === 'boolean' : row.added === null)
  const samples = duration * 16 + offset
  assert.equal(
    endPacket,
    correlation >= minCorrelation && samples > 1280 && samples <= sent.length * 1280
      ? Math.ceil(samples / 1280)
      : null
  )
  const bound = endPacket === null ? null : sent[endPacket - 2]
  const end = endPacket === null ? null : sent[endPacket - 1]
  return {
    id,
    mode,
    split,
    correctApp: pass,
    action47: row.added,
    wrongDraft: wrong,
    unexpectedApp: !target && last[1] >= 0,
    early: pass && bound !== null && stable <= bound,
    earlyLeadBoundMs: pass && bound !== null ? n2(bound - stable) : null,
    aligned: end !== null,
    offsetMs: offset / 16,
    correlation,
    packets: sent.length,
    trigger: row.trigger,
    speechPacketToScreenMs: end === null ? null : n2(final - end),
    stopToScreenMs: n2(final - stop),
    endpointMs: end === null ? null : n2(stop - end),
    released: row.released,
    overflow: row.overflow,
  }
})
const by = (list, key) => list.filter((x) => x[key]).length
function summarize(items) {
  const supported = items.filter((r) => r.split === 'positive' || smoke)
  const unsupported = items.filter((r) => ['near', 'far'].includes(r.split))
  const open = items.filter((r) => r.split === 'free')
  const out = (group) => ({
    n: group.length,
    draft: by(group, 'wrongDraft'),
    final: by(group, 'unexpectedApp'),
  })
  const times = (key) => {
    const values = supported.map((r) => r[key]).filter((t) => t !== null)
    return { n: values.length, median: quantile(values, 0.5), p95: quantile(values, 0.95) }
  }
  return {
    n: items.length,
    aligned: by(items, 'aligned'),
    auto: by(items, 'trigger'),
    released: by(items, 'released'),
    overflow: by(items, 'overflow'),
    minCorrelation: Math.min(...items.map((r) => r.correlation)),
    supported: {
      n: supported.length,
      pass: by(supported, 'correctApp'),
      added: by(supported, 'action47'),
      early: by(supported, 'early'),
      wrong: by(supported, 'wrongDraft'),
      endpoint: times('endpointMs'),
      stop: times('stopToScreenMs'),
      speech: times('speechPacketToScreenMs'),
    },
    unsupported: out(unsupported),
    open: out(open),
  }
}
const scores = Object.fromEntries(
  modes.map((m) => [m, summarize(cases.filter((r) => r.mode === m))])
)
console.log(
  JSON.stringify({ chromium: [...new Set(rows.map((r) => r.chromium))], scores, cases }, null, 2)
)
