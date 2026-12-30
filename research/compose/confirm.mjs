// Validate every positive after the two masked reviews. Only frozen offers
// participate, no model calls or modifications to a candidate.
import { createMachine } from '../../public/program.js'
import { read, lines } from './blind/common.mjs'
import assert from 'node:assert/strict'
const data = (name) => lines(read(new URL('results/free/' + name + '.jsonl', import.meta.url)))
const answers = data('review'),
  first = data('reviews'),
  second = data('second')
const verdicts = (rows) => rows.map(({ key, pass }) => [key, pass]).sort()
assert.deepEqual(verdicts(first), verdicts(second))
assert.equal(first.length, answers.length)
const positive = first.filter((x) => x.pass)
const checks = {
  '90aa183e522668f2'(app, value) {
    for (let i = 1; i <= 3; i++) {
      assert(app.press('한 번 추가'))
      assert.equal(value('누적 · 회'), i)
    }
    assert(app.press('한 번 빼기'))
    assert.equal(value('누적 · 회'), 2)
  },
  cfcc74f665d1ff25(app, value) {
    for (const [order, date] of [
      ['a', '2026-03-07'],
      ['b', '2026-03-05'],
      ['c', '2026-03-06'],
    ]) {
      app.set('일정', order)
      app.set('마감일', date)
      assert(app.press('추가'))
    }
    const open = () => value('누르면 완료').map((a) => a[0])
    assert.deepEqual(open(), ['b', 'c', 'a'])
    assert(app.press('누르면 완료', 1))
    assert.deepEqual(open(), ['b', 'a'])
    assert(app.press('완료 · 누르면 복원', 0))
    assert.deepEqual(open(), ['b', 'c', 'a'])
  },
  e84b8224bbe7c85b(app, value) {
    assert.equal(app.read('기준량'), 4)
    app.set('목표량', 1)
    for (const [name, qty, u] of [
      ['김치', 240, 'g'],
      ['물', 100, 'ml'],
    ]) {
      app.set('재료', name)
      app.set('원래양', qty)
      app.set('단위', u)
      assert(app.press('추가'))
    }
    assert.deepEqual(value('분량표'), [
      ['김치', 240, 60, 'g'],
      ['물', 100, 25, 'ml'],
    ])
    app.set('목표량', 6)
    assert.deepEqual(value('분량표'), [
      ['김치', 240, 360, 'g'],
      ['물', 100, 150, 'ml'],
    ])
  },
}
assert.deepEqual(positive.map((x) => x.key).sort(), Object.keys(checks).sort())
for (const { key } of positive) {
  const { specs } = answers.find((x) => x.key === key)
  const app = createMachine(specs[0].source)
  checks[key](app, (name) => app.view.find((x) => x.label === name).value)
  console.log('PASS', key)
}
