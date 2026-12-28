import assert from 'node:assert/strict'
import test from 'node:test'
import { readFileSync } from 'node:fs'
import { model } from '../factors/load.mjs'
import { score } from '../projection/judge.mjs'
import { local } from './load.mjs'
import { compact, windows, evidence, cutoffs, makeLocal } from './positions.js'

const json = (p) => JSON.parse(readFileSync(new URL(p, import.meta.url)))
test('each term is attached to exactly the characters it covers', () => {
  const text = '가, 나 2.5 km'
  assert.equal(compact(text), '가나#km')
  const seen = new Map()
  const word = windows(text, (i, key) => {
    assert.equal(compact(text)[i], key[Number(key[0]) + 1])
    if (!seen.has(key)) seen.set(key, [])
    seen.get(key).push(i)
  })
  assert.equal(word, '가나#km')
  assert.deepEqual(seen.get('1나#km'), [2])
  assert.deepEqual(seen.get('0k'), [3])
  assert.equal([...seen.values()].flat().length, 30)
})
test('pooling keeps evidence in separate classes and sums across positions', () => {
  const m = { grams: { '0가': [0, 32], '0나': [2, 64] }, bias: Array(6).fill(0) }
  const v = evidence(m, '가나')
  assert.deepEqual(
    v.map((x) => x.at),
    [0, 0, 1, 0, 0, 0]
  )
  assert.equal(v[0].probability, (Math.E + 1) / (Math.E + 2))
  assert.equal(v[1].probability, 2 / 3)
  assert.equal(v[2].probability, (Math.exp(2) + 1) / (Math.exp(2) + 2))
})
test('weighted grid reproduces the chosen cutoffs for both arms', () => {
  const result = json('model/calibration.json')
  assert.deepEqual(Object.values(result.n), [32, 654, 32, 654])
  for (const k of Object.keys(cutoffs)) {
    const xs = result[k].trials
    assert.deepEqual(
      xs.map((x) => x.t),
      result.grid
    )
    for (const row of xs) {
      const rates = row.correct.map((n, i) => n / Object.values(result.n)[i])
      assert(rates.every((x) => x >= 0 && x <= 1))
      assert.equal(row.mean, rates.reduce((s, x) => s + x, 0) / rates.length)
    }
    assert.equal(xs.toSorted((a, b) => b.mean - a.mean)[0].t, result[k].best)
    assert.equal(result[k].best, cutoffs[k])
  }
})
test('both model artifacts rely on the same frozen base', () => {
  const b = model('plus')
  for (const name of ['pooled', 'aligned'])
    assert.equal(typeof makeLocal(b, local(name)), 'function')
})
if (process.env.FACTOR_DEV) {
  test('known examples only, no unseen test inputs', () => {
    const base = model('plus')
    for (const name of ['pooled', 'aligned']) {
      const infer = makeLocal(base, local(name))
      for (const x of [
        '',
        '비밀번호 저장',
        '1만분 이상 걸린 시간 기록의 평균',
        '20점부터 40점까지',
        '시간',
      ].map((x, i) => (i === 4 ? x.repeat(300) : x)))
        assert.equal(infer(x), null)
      const counts = {}
      for (const row of json('../../flow/reading.json')) {
        const g = { ...row, metrics: [row.op], threshold: null, condition: null }
        const r = score(g, infer(row.text))
        counts[r.reason] = (counts[r.reason] ?? 0) + 1
      }
      console.log(name, counts)
    }
  })
}
