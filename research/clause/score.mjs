import assert from 'node:assert/strict'
import fs from 'node:fs'
import { predict } from './predict.mjs'
const read = (f) => JSON.parse(fs.readFileSync(f + '.json', 'utf8'))
const requests = read('requests'),
  review = read('review'),
  base = read('base'),
  gen = read('generated')
assert.equal(review.length, 20)
const names = Object.keys(base.summary)
for (const name of names) base.summary[name].passed = 0
const graded = requests.map(({ id, text, checks }, i) => {
  const r = review.find((x) => x.id === id)
  assert.equal(base.rows[i].text, text)
  assert.deepEqual(gen[i], { id, ...predict(text) })
  for (const name of names) {
    const a = r[name]
    assert.equal(typeof a.passed, 'boolean')
    assert.ok(a.note?.trim())
    if (a.passed) {
      assert.ok(['widget', 'program'].includes(base.rows[i][name].status))
      base.summary[name].passed++
    }
  }
  return { ...gen[i], checks, ...r.clause }
})
fs.writeFileSync('graded.json', JSON.stringify([...graded, ...read('examples')], null, 2))
fs.writeFileSync('summary.json', JSON.stringify(base.summary, null, 2))
