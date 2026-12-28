import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { annotate } from '../research/math/acoustic-labels.js'
import { headHash } from '../research/math/ear-check.js'
import { followup } from '../research/math/next-speech.js'
import { hash } from '../research/math/source.js'
import { lines } from '../research/math/selection.js'
import { startSpeech } from '../voice-bridge.js'

const read = (file) =>
  readFileSync(new URL('../research/results/math/' + file + '.jsonl', import.meta.url), 'utf8')

test('numeric tags distinguish native and Sino-Korean readings from identical letters in other words', () => {
  const r = annotate('이름이 2인 사람이 12명입니다.')
  assert.deepEqual(r.values, [2, 12])
  assert.deepEqual(
    r.tags.filter((t) => t[0] === '#'),
    ['#이', '#열', '#두']
  )
  assert.deepEqual(annotate('12+3=15').tags, ['#십', '#이', '·', '#삼', '·', '#십', '#오'])
})

test('the second set of forty has the fixed order, distinct tasks and the next seeds', () => {
  const [, ...rows] = read('dmath-typed').trim().split('\n').map(JSON.parse)
  const { samples } = followup(rows)
  assert.equal(read('ear-next'), lines(samples))
  assert.equal(
    hash(lines(samples)),
    '3543440785fef335940538142d43371565dc92e9e1ba73bf5ed933fc5bb6b271'
  )
  assert.ok(samples.every((r, i) => r.seed === 28141 + i && r.speaker === (i % 2 ? 'M1' : 'F1')))
})

test('development recordings are distinct, with no F1 or M1 audio', () => {
  const log = read('ear-development')
  assert.equal(hash(log), '5f81528984d646dd4a2e0b29ce9516954d7b7e2c0316a2d7840b17b40ce13eb7')
  const [info, ...rows] = log.trim().split('\n').map(JSON.parse)
  assert.equal(info.model, headHash())
  assert.equal(info.count, 225)
  assert.equal(new Set(rows.map((r) => r.wav)).size, 225)
  assert.ok(rows.every((r, i) => r.seed === 32200 + i && r.speaker === (i % 2 ? 'M5' : 'F5')))
})

test('numeric review requires both Korean models and exclusive control over the alternate reading', async () => {
  const mixed = { zipformer: true, model: 'unused', review: 'unused', quantityHead: 'unused' }
  for (const change of [
    { zipformer: false },
    { review: null },
    { language: 'en' },
    { words: true },
    { tail: true },
    { refine: 'unused' },
  ])
    await assert.rejects(startSpeech({ ...mixed, ...change }), /Quantity recognition/)
})
