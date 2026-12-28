import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import { features, wordsFor, readFactors, assemble, makeReader } from './reader.js'
import { model } from './load.mjs'
import { score } from '../projection/judge.mjs'

const read = (file) => readFileSync(new URL(file, import.meta.url), 'utf8')

test('shared Flow guard and word-count limit', () => {
  const guard = (src) =>
    src
      .slice(src.indexOf('typeof text'), src.indexOf('words.length > 48') + 18)
      .replaceAll(/\s/g, '')
  const original = guard(read('../../../public/flow.js'))
  assert(original.length > 180)
  assert.equal(guard(read('reader.js')), original)
  for (const x of [
    '',
    null,
    'hello',
    '카드번호를 입력해',
    '금액 1만원 이상',
    '-5도',
    '금액 12,3456',
    '시각 '.repeat(49),
  ])
    assert.equal(wordsFor(x), null)
  assert.deepEqual(wordsFor('시간 1,200.5분'), ['시간', '1200.5', '분'])
  assert.deepEqual(features('한번에 100 KM'), features('한 번에 2.5km'))
})

test('finite, integer, compact learned weights with identical recording gate', () => {
  const c = model('corpus'),
    d = model('plus')
  const gate = (m) =>
    Object.fromEntries(
      Object.entries(m.rows)
        .filter(([, row]) => row[0] === 0)
        .map(([name, row]) => [name, row[1]])
    )
  assert.deepEqual(gate(c), gate(d))
  assert.deepEqual(c.labels, d.labels)
  for (const [term, values] of Object.entries(c.rows)) {
    if (values[0] !== 0) continue
    assert.equal(d.rows[term][1], values[1])
  }
})

// Graph checks use no text-to-app inference.
test('compiler and execution cover all supported unit, scope and aggregate combinations', () => {
  const labels = model('corpus').labels
  let tested = 0
  for (const unit of labels.unit) {
    for (const scope of labels.scope) {
      for (const [i, m] of labels.metric.entries()) {
        for (const extra of [null, ...labels.metric.slice(i + 1)]) {
          for (const condition of [null, 'ge', 'gt']) {
            const metrics = extra ? [m, extra] : [m]
            const threshold = condition ? 10 : null
            const g = { unit, metrics, scope, condition, threshold }
            const prediction = assemble({ ...g, literal: 1, confidence: 1 })
            assert.equal(score(g, prediction).verdict, 'pass', JSON.stringify(g))
            tested++
          }
        }
      }
    }
  }
  assert.equal(tested, 720)
})

if (process.env.FACTOR_DEV) {
  test('the 32 existing public development prompts only', () => {
    const dev = JSON.parse(read('../../flow/reading.json'))
    assert.equal(dev.length, 32)
    for (const name of ['corpus', 'plus']) {
      const weights = model(name),
        infer = makeReader(weights)
      const counts = {}
      for (const g of dev) {
        const result = score(
          { ...g, metrics: [g.op], condition: null, threshold: null },
          infer(g.text)
        )
        counts[result.reason] = (counts[result.reason] ?? 0) + 1
      }
      console.log(name, counts)
      assert.equal(readFactors(weights, '과목별 40점 이상 80점 미만 기록'), null)
      assert.equal(readFactors(weights, '1만분 이상 걸린 시간 기록의 평균'), null)
    }
  })
}
