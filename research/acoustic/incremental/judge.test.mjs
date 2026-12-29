import test from 'node:test'
import assert from 'node:assert/strict'
import { measure, metrics, incorrectCue } from './judge.mjs'
import { compose } from '../../relations/compose.js'
import { lower } from '../../relations/lower.js'

const key = ['무게', true, 'mean', 'ge', 20]
const wrong = ['무게', true, 'mean', 'gt', 20]
function source(k) {
  if (!k) return null
  return lower(
    compose(
      { kind: 'number', unit: k[0], keyName: '팀', threshold: k[4] },
      { partition: 'key', reducer: k[2], comparison: k[3] === 'ge' ? 'inclusive' : 'strict' }
    )
  ).source
}
function replay(sequence, goal = key, partial = {}) {
  const trial = { id: 'check', stop: 1440, duration: 1423 }
  const events = sequence.map((prediction, i) => {
    const final = i === 4
    const audioMs = final ? 1440 : 480 + i * 320
    return {
      prediction,
      source: source(prediction),
      final,
      audioMs,
      ready: audioMs + (final ? 48 : 12),
      transcript: null,
      partial: partial[i],
    }
  })
  return measure(
    trial,
    {
      events,
      mode: 'staged',
      work: 120,
      encoder: 105,
      decode: 0,
      head: 11,
      planner: 4,
      maxLag: 22,
    },
    goal,
    new Map()
  )
}
test('a partial is never an early correct program', () => {
  const r = replay([null, null, null, null, key], key, { 1: { field: '무게', team: true } })
  assert(r.pass && r.by250)
  assert.equal(r.partialInput, 812)
  assert(!r.early && !r.clean && !r.wrong)
  assert.equal(r.stopMs, 48)
  assert.equal(r.endMs, 65)
})
test('an interrupted preview must become correct again before the last sample', () => {
  const r = replay([null, key, null, key, key])
  assert(!r.early)
  assert.equal(r.lead, -29)
  const good = replay([null, key, key, key, key])
  assert(good.early && good.clean && !good.wrong)
  assert.equal(good.lead, 611)
  const bad = replay([null, wrong, key, key, key])
  assert(bad.pass && bad.early && !bad.clean && bad.wrong)
  assert.equal(bad.lead, 291)
  assert.equal(metrics([good, r, bad]).clean, 1)
})
test('wrong cues and false apps are counted separately', () => {
  assert(incorrectCue({ field: '금액' }, key))
  assert(incorrectCue({ filter: ['gt', 20] }, key))
  assert(!incorrectCue({ team: true, op: 'mean' }, key))
  const r = replay([null, null, key, key, key], key, { 0: { op: 'high' } })
  assert(r.clean && r.wrongCue && r.anyWrong)
  const out = replay([null, null, null, null, null], null, { 2: { field: '무게' } })
  assert(out.pass && out.anyWrong && !out.app)
  assert(!replay([null, null, null, key, key], null).pass)
})
test('published first-round traces keep the same score', async () => {
  const { readFileSync } = await import('node:fs')
  const { gunzipSync } = await import('node:zlib')
  const load = (path) => readFileSync(new URL('../' + path, import.meta.url))
  const parse = (bytes) =>
    bytes
      .toString()
      .trim()
      .split('\n')
      .map((s) => JSON.parse(s))
  const inputs = new Map(parse(load('blind.jsonl')).map((r) => [r.id, r]))
  const totals = JSON.parse(load('results/summary.json')).summary.blind
  const cases = parse(gunzipSync(load('results/runs.jsonl.gz'))).filter(
    (x) => inputs.get(x.id)?.split === 'blind'
  )
  for (const mode of ['direct', 'text']) {
    const rows = cases.map((r) =>
      measure(
        r,
        r.runs.find((x) => x.mode === mode),
        inputs.get(r.id).target,
        new Map()
      )
    )
    const m = metrics(rows)
    assert.equal(m.pass, totals[mode].pass)
    assert.equal(m.wrong, totals[mode].wrongDraft)
    for (const key of ['early', 'by250', 'stopMs', 'endMs'])
      assert.deepEqual(m[key], totals[mode][key])
  }
})
