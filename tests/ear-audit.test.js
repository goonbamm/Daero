import assert from 'node:assert/strict'
import { test } from 'node:test'
import { readFileSync } from 'node:fs'
import { by, changes, checkEvents, metrics, pair } from '../research/math/ear-audit.js'
import { voiceCheck } from '../research/math/voice-check.js'
import { unpack } from '../research/math/codec.js'
import { generate } from '../research/math/infer.js'
import { compute, probes } from '../research/math/check.js'

const success = (ready) => ({ ready, done: 1200, edits: 6, numberMatch: true })
const fail = { ready: null, done: 1500, edits: 0, numberMatch: false, reason: 'quantities' }

test('deadlines include ties, all failures and regressions', () => {
  const group = [
    { ordinary: fail, numeric: success(0) },
    { ordinary: success(249), numeric: fail },
    { ordinary: success(250), numeric: success(250) },
    { ordinary: success(2000), numeric: success(250.1) },
    { ordinary: success(2000.1), numeric: success(2000) },
    { ordinary: success(0), numeric: success(-320) },
    { ordinary: fail, numeric: { ...fail, done: null, reason: 'recognizer' } },
  ]
  assert.deepEqual(metrics(group, 'numeric'), {
    n: 7,
    numbers: 5,
    end: 2,
    quarter: 3,
    two: 5,
    final: 5,
    edits: 30,
    used: 0,
    recogErrors: 1,
    median: 1200,
    p95: 1500,
  })
  assert.deepEqual(
    changes(group, (v) => by(v, 'quarter')),
    {
      gained: [group[0]],
      lost: [group[1]],
      both: 2,
      neither: 3,
    }
  )
  assert.equal(by(fail, 'final'), false)
})

test('paired rows must refer to identical audio and alternate order', () => {
  const row = { id: '10', check: { learned: { identity: true } } }
  const sample = { speaker: 'F1' }
  const group = { subset: [row], samples: [sample] }
  const log = { wav: 'a', duration: 7004, first: true }
  assert.equal(pair(group, [log], [{ ...log, first: false }])[0].typed, true)
  for (const change of [{ wav: 'b' }, { duration: 7005 }, { first: true }, { first: undefined }])
    assert.throws(() => pair(group, [log], [{ ...log, first: false, ...change }]))
})

test('earlier displayed text must have reached the microphone client', () => {
  const first = { raw: '사과 여섯 개', time: 300, final: false, assisted: false, words: '' }
  const last = {
    raw: '사과6개를2명에게나누면',
    time: 1900,
    final: true,
    assisted: true,
    words: '사과 6개를 두 명에게 나누면',
  }
  const record = {
    id: '1',
    events: [first, last],
    frames: [
      { text: '사과 6 개', at: 320 },
      { text: last.raw, at: 1930 },
    ],
    done: 1930,
  }
  checkEvents(record, true)
  assert.throws(() => checkEvents(record, false))
  assert.throws(() => checkEvents({ ...record, events: [{ ...first, time: 400 }, last] }, true))
  assert.throws(() => checkEvents({ ...record, events: [first, { ...last, final: false }] }, true))
  assert.throws(() =>
    checkEvents({ ...record, events: [{ ...first, words: last.words }, last] }, true)
  )
  assert.throws(() => checkEvents({ ...record, frames: [...record.frames].reverse() }, true))
})

test('a correct preview earns no early credit across a later wrong reading', () => {
  const weights = unpack(readFileSync(new URL('../research/math/weights.bin', import.meta.url)))
  const text = '사과 24개를 6명이 똑같이 나누면 한 명이 몇 개씩 먹을 수 있을까요?'
  const row = { id: 'p', values: [24, 6], program: [0, 1, '/'], answer: 4 }
  function frame(at, text) {
    const app = generate(weights, text)
    return {
      at,
      text,
      controls: app.values,
      source: app.options[0].source,
      answer: String(compute(app.options[0].program, app.values)),
    }
  }
  const first = frame(2000, text),
    wrong = frame(2900, text.replace('24', '48')),
    last = frame(3500, text)
  const r = {
    id: 'p',
    duration: 3000,
    ended: 3050,
    done: 3510,
    wav: '8'.repeat(64),
    frames: [first, wrong, last],
    events: [{ final: true, raw: text }],
    trials: probes(row)
      .slice(1)
      .map(({ inputs, result }) => ({ inputs, shown: String(result) })),
  }
  assert.equal(voiceCheck(row, r, weights).ready, 500)
  assert.equal(voiceCheck(row, { ...r, frames: [first, last] }, weights).ready, -1000)
  const failed = voiceCheck(
    row,
    { ...r, frames: [first, wrong], events: [{ final: true, raw: wrong.text }] },
    weights
  )
  assert.equal(failed.ready, null)
  assert.equal(failed.reason, 'quantities')
})
