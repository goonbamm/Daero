// Regrade the observed screen states against the exact matching offline PCM trial.
import { readFileSync } from 'node:fs'
import { createHash } from 'node:crypto'
import { gunzipSync } from 'node:zlib'
import { join } from 'node:path'
import assert from 'node:assert/strict'
import { grade } from '../../grade.mjs'
import { quantile } from '../judge.mjs'

const [folder, browserPath] = process.argv.slice(2)
const { rows, scores } = JSON.parse(readFileSync(browserPath))
const lines = (buf) =>
  buf
    .toString()
    .trim()
    .split('\n')
    .map((s) => JSON.parse(s))
const trials = lines(gunzipSync(readFileSync(join(folder, 'runs.jsonl.gz'))))
const byID = new Map(trials.map((r) => [r.id, r]))
const docs = lines(readFileSync(new URL('data/holdout.jsonl', import.meta.url)))
const selected = docs.filter((_, i) => [0, 1, 2, 3, 40, 52].includes(i % 60))
const modes = ['staged', 'previous', 'text']
const reports = {}
assert.equal(rows.length, 18 * 3)
assert.equal(selected.length, 18)
const sourceID = (s) => (s ? createHash('sha256').update(s).digest('hex').slice(0, 16) : null)

for (const [i, { id, target }] of selected.entries()) {
  const row = byID.get(id)
  for (let j = 0; j < 3; j++) {
    const live = rows[i * 3 + j]
    assert.equal(live.id, id)
    assert.equal(live.mode, modes[(i + j) % 3])
    assert.equal(live.positive, !!target)
    assert.equal(live.duration, row.duration)
    assert.equal(live.pcm, row.sha256)
    assert.equal(live.packets * 80, row.stop)
    assert(live.stopMs >= live.sendStartMs && live.stopToDOM >= 0)
    assert(Math.abs(live.stopMs - live.duration + live.stopToDOM - live.audioEndToDOM) < 0.03)
    const events = row.runs.find((x) => x.mode === live.mode).events
    const sources = new Map([[null, null]])
    for (const event of events) {
      const k = sourceID(event.source)
      if (sources.has(k)) assert.equal(sources.get(k), event.source)
      sources.set(k, event.source)
    }
    let previous = -Infinity,
      stable = null,
      wrong = false
    const last = live.rendered.at(-1)
    for (const frame of live.rendered) {
      assert.equal(frame.done, frame === last)
      assert(frame.ms >= previous)
      previous = frame.ms
      assert(sources.has(frame.program))
      const source = sources.get(frame.program)
      const ok = grade(source, target).pass
      const action = ok && (!target || frame.add)
      assert.equal(frame.vmPass, ok)
      assert.equal(frame.app, !!source)
      assert.equal(frame.pass, action)
      if (!action) stable = null
      else if (target) stable ??= frame.ms
      if (frame !== last && !ok && source) wrong = true
    }
    assert.equal(last.program, sourceID(events.at(-1).source))
    assert.equal(live.pass, last.pass)
    assert.equal(live.vmPass, last.vmPass)
    assert.equal(live.app, last.app)
    assert.equal(live.stable, stable)
    assert.equal(live.early, stable !== null && stable < row.duration)
    assert.equal(live.wrong, wrong)
    assert(Math.abs(last.ms - row.duration - live.audioEndToDOM) < 0.03)
    if (target && last.pass) assert.equal(typeof live.action47, 'boolean')
    else assert.equal(live.action47, null)
  }
}
for (const name of modes) {
  const slice = rows.filter((x) => x.mode === name)
  const pos = slice.filter((x) => x.positive)
  const neg = slice.filter((x) => !x.positive)
  const count = (key) => pos.reduce((n, r) => n + Number(!!r[key]), 0)
  const times = (key) =>
    [0.5, 0.95].map((q) =>
      quantile(
        pos.map((row) => row[key]),
        q
      )
    )
  const result = {
    positive: pos.length,
    pass: count('pass'),
    vmPass: count('vmPass'),
    early: count('early'),
    action47: count('action47'),
    wrong: count('wrong'),
    outside: neg.length,
    wrongFinal: neg.filter((x) => x.app).length,
    stopToDOM: times('stopToDOM'),
    audioEndToDOM: times('audioEndToDOM'),
  }
  assert.deepEqual(result, scores[name])
  reports[name] = result
}
console.log(
  'Verified',
  rows.length,
  'browser runs, matching packet hashes, screen states, VM and summary.'
)
console.log(JSON.stringify(reports, null, 2))
