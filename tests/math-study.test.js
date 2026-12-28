import assert from 'node:assert/strict'
import test from 'node:test'
import { readFileSync } from 'node:fs'
import { skeleton } from '../research/math/source.js'
import { listenSubset, manifest, select } from '../research/math/selection.js'
import { reading, transcript } from '../research/math/speech.js'
import { unpack } from '../research/math/codec.js'
import { generate } from '../research/math/infer.js'
import { retrieval, assess } from '../research/math/compare.js'
import { voiceCheck, screenCheck } from '../research/math/voice-check.js'
import { probes } from '../research/math/check.js'

const request = '모임에서 사과 24개를 6명이 똑같이 나누면 한 명이 몇 개씩 먹을 수 있을까요?'
const item = {
  id: '12',
  request,
  values: [24, 6],
  program: [0, 1, '/'],
  answer: '4',
  mask: skeleton(request),
}
const data = unpack(readFileSync(new URL('../research/math/weights.bin', import.meta.url)))
test('spelled counts stay distinct from particles and words, including counter suffixes', () => {
  for (const [t, expected] of [
    ['오이와 사과 사이', '오이와 사과 사이'],
    ['이 사람은 백이 됩니다', '이 사람은 100이 됩니다'],
    ['사과 스물네 개와 배 여섯 개', '사과 24 개와 배 6 개'],
    ['천이백원과 만 원', '1200원과 10000 원'],
    ['전부 구십육이 되었습니다', '전부 96이 되었습니다'],
    ['이번에는 이 어떤 수에 삼을 곱해', '이번에는 이 어떤 수에 3을 곱해'],
  ])
    assert.equal(transcript(t), expected)
  assert.deepEqual(transcript(reading(request)).match(/[0-9]+/g), ['24', '6'])
})

test('the masked overlap rule applies to inadmissible training rows, duplicates, and speech selection', () => {
  const another = { ...item, id: '13', request: request.replace('24', '32') }
  const excluded = { ...item, id: '14', mask: 'seen' }
  const unique = { ...item, id: '15', mask: 'new', program: [0, 1, '*'] }
  const rows = select([item], new Set(['seen']), [item, another, excluded, unique])
  assert.deepEqual(
    rows.map((r) => r.group),
    ['primary', 'duplicate', 'train', 'primary']
  )
  assert.deepEqual(
    rows.map((r) => r.seen),
    [true, true, true, false]
  )
  const pool = Array.from({ length: 100 }, (_, i) => ({ ...item, group: 'primary', id: String(i) }))
  const chosen = listenSubset(pool)
  assert.equal(chosen.length, 40)
  assert.deepEqual(chosen, listenSubset([...pool].reverse()))
  const speech = manifest(pool)
  assert.equal(speech[0].seed, 28101)
  assert.equal(speech[1].speaker, 'M1')
  assert.deepEqual(Object.keys(speech[0]).sort(), ['id', 'request', 'seed', 'speaker'])
})

test('retrieval only selects the same arity and transfers positions to new values', () => {
  const other = { ...item, id: '9', values: [2, 3, 4], program: [0, 1, '+', 2, '*'] }
  const nearest = retrieval([other, item, { ...item, id: '13' }])
  const q = request.replace('24', '48')
  const found = nearest(q)
  assert.equal(found.id, item.id)
  assert.equal(found.cosine, 1)
  const checked = assess(
    { ...item, request: q, values: [48, 6], answer: '8' },
    {
      planner: { type: 'split', amount: 48, people: 6 },
      nearest: found,
      learned: [[0, 1, '+'], found.program],
    }
  )
  assert.equal(checked.nearest.reason, null)
  assert.equal(checked.planner.reason, 'edit')
  assert.equal(checked.learned.reason, 'initial')
  assert.equal(checked.rank, 2)
})

test('a fleeting correct surface does not get credit for an earlier deadline', () => {
  const source = generate(data, request).options[0].source
  const visible = { source, text: request, controls: item.values, answer: '4' }
  const blank = { source: null, text: '모임에서', controls: [], answer: null }
  const trials = probes(item)
    .slice(1)
    .map(({ inputs, result }) => ({ inputs, shown: String(result) }))
  const record = {
    id: item.id,
    events: [{ raw: request, final: true }],
    wav: 'a'.repeat(64),
    duration: 5100,
    ended: 5120,
    done: 5500,
    trials,
    frames: [
      { ...visible, at: 3400 },
      { ...blank, at: 3900 },
      { ...visible, at: 5400 },
    ],
  }
  assert.equal(voiceCheck(item, record, data).ready, 300)
  const uninterrupted = { ...record, frames: [record.frames[0], record.frames[2]] }
  assert.equal(voiceCheck(item, uninterrupted, data).ready, -1700)
  const wrong = [{ ...trials[0], shown: '4' }, ...trials.slice(1)]
  assert.equal(voiceCheck(item, { ...record, trials: wrong }, data).reason, 'live edit')
  assert.equal(voiceCheck(item, { ...record, error: 'no-speech' }, data).ready, null)
  assert.throws(() =>
    voiceCheck(item, { ...record, frames: [{ ...visible, at: 5400, source: 'fiction' }] }, data)
  )
  const ui = { ...visible, ready: 32, compute: 2, id: item.id, trials }
  assert.equal(screenCheck(item, ui, data).edits, trials.length)
  assert.equal(screenCheck(item, { ...ui, answer: '8' }, data).reason, 'display')
})
