// Compare two independent real-time browser runs. Frame visibility and
// runtime can differ, but the requests, packet bytes and final apps must match.
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { quantile } from '../incremental/judge.mjs'

const [old, updated] = process.argv.slice(2).map((p) => JSON.parse(readFileSync(p)))
assert.equal(old.chromium, updated.chromium)
assert.equal(old.rows.length, 54)
assert.equal(updated.rows.length, 54)
let total = 0,
  minSlack = Infinity
for (const [i, r] of updated.rows.entries()) {
  const prior = old.rows[i]
  for (const key of [
    'id',
    'mode',
    'pcm',
    'duration',
    'packets',
    'positive',
    'pass',
    'vmPass',
    'app',
    'action47',
  ])
    assert.equal(r[key], prior[key], r.id + ': ' + key)
  assert.equal(r.rendered.at(-1).program, prior.rendered.at(-1).program)
  assert.equal(r.sentMs.length, r.packets)
  assert.equal(r.sendStartMs, r.sentMs[0])
  assert(r.stopMs >= r.sentMs.at(-1))
  let last = -1
  for (const [j, t] of r.sentMs.entries()) {
    const due = Math.min((j + 1) * 80, r.duration)
    assert(t >= last && t + 0.11 >= due)
    total++
    minSlack = Math.min(minSlack, t - due)
    last = t
  }
}
const summary = {}
const q = (x) => [0.5, 0.95].map((prob) => Number(quantile(x, prob).toFixed(2)))
for (const name of ['staged', 'previous', 'text']) {
  function subset(study) {
    const positive = study.rows.filter((r) => r.mode === name && r.positive)
    assert.equal(positive.length, 12)
    return {
      ...study.scores[name],
      endToStop: q(positive.map((r) => r.stopMs - r.duration)),
    }
  }
  summary[name] = { old: subset(old), updated: subset(updated) }
}
console.log(JSON.stringify({ total, minSlackMs: Number(minSlack.toFixed(3)), summary }, null, 2))
