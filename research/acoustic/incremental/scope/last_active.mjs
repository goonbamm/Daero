// Supplementary endpoint analysis. The last frame that clears the detector's
// energy threshold need not contain the last phoneme or audible sample.
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { createHash } from 'node:crypto'
import { gunzipSync } from 'node:zlib'
import { join } from 'node:path'
import { quantile } from '../judge.mjs'
import { modes, schedule, selected } from './sample.mjs'
import { grade } from '../../grade.mjs'
import { Endpoint } from '../../web/endpoint.js'

const [folder] = process.argv.slice(2)
const load = (name) => readFileSync(join(folder, name))
const [header, ...records] = gunzipSync(load('capture.jsonl.gz'))
  .toString()
  .trim()
  .split('\n')
  .map((s) => JSON.parse(s))
const source = '../../web/endpoint.js'
assert.equal(
  header.versions[source],
  createHash('sha256')
    .update(readFileSync(new URL(source, import.meta.url)))
    .digest('hex')
)
assert.equal(new Endpoint().pause, 80)
const { cases } = JSON.parse(load('capture.json'))
assert.equal(cases.length, 72)
assert.equal(records.length, 72)
const rounded = (x) => Number(x.toFixed(2))
const values = []
const jobs = schedule(selected)
for (const [i, r] of records.entries()) {
  const t = cases[i]
  assert.equal(t.id, r.id)
  assert.equal(t.mode, r.mode)
  assert.equal(r.trigger, t.trigger)
  // At the first triggering packet there are exactly 80..83 quiet
  // 20-ms frames. The latest active frame is in packet K - 20.
  assert(Number.isInteger(r.trigger) && r.trigger > 21 && r.sent.length >= r.trigger)
  const packet = r.trigger - 20
  const end = r.sent[packet - 1]
  const { doc, mode } = jobs[i]
  assert.equal(doc.id, r.id)
  assert.equal(mode, r.mode)
  const valid = r.programs.map((source) => grade(source, doc.target).pass)
  const until = r.frames.findLastIndex(
    (frame) => frame.index < 0 || !frame.add || !valid[frame.index]
  )
  const firstCorrect = t.correctApp ? r.frames[until + 1].at : null
  // Check that only the choice of end anchor has changed.
  if (t.correctApp && r.endPacket !== null)
    assert.equal(t.earlyLeadBoundMs, rounded(r.sent[r.endPacket - 2] - firstCorrect))
  const earlyAt = (shift) => firstCorrect !== null && firstCorrect <= r.sent[packet - 2 + shift]
  values.push({
    id: r.id,
    mode: r.mode,
    split: t.split,
    activePacket: packet,
    delta: r.endPacket === null ? null : packet - r.endPacket,
    programEarly: earlyAt(0),
    earlyIfOnePacketEarlier: earlyAt(-1),
    earlyIfOnePacketLater: earlyAt(1),
    readyLeadBeforeStopMs: firstCorrect === null ? null : rounded(r.stop - firstCorrect),
    activeToStopMs: rounded(r.stop - end),
    activeToScreenMs: rounded(r.final - end),
  })
}
const agreement = values.filter((x) => x.delta !== null).map((x) => x.delta)
const scores = Object.fromEntries(
  modes.map((mode) => {
    const group = values.filter((r) => r.split === 'positive' && r.mode === mode)
    const count = (key) => group.filter((r) => r[key]).length
    const pair = (key) =>
      [0.5, 0.95].map((p) =>
        quantile(
          group.map((r) => r[key]),
          p
        )
      )
    return [
      mode,
      {
        n: group.length,
        early: count('programEarly'),
        earlier: count('earlyIfOnePacketEarlier'),
        later: count('earlyIfOnePacketLater'),
        readyBeforeStop: group.filter((x) => x.readyLeadBeforeStopMs > 0).length,
        activeToStop: pair('activeToStopMs'),
        activeToScreen: pair('activeToScreenMs'),
      },
    ]
  })
)
console.log(
  JSON.stringify(
    {
      postHoc: true,
      available: agreement.length,
      same: agreement.filter((x) => x === 0).length,
      withinOne: agreement.filter((x) => Math.abs(x) <= 1).length,
      scores,
      values,
    },
    null,
    2
  )
)
