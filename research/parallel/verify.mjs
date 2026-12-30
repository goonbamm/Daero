import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { createHash } from 'node:crypto'
const sha = (path) => createHash('sha256').update(readFileSync(path)).digest('hex')
const load = (path) => JSON.parse(readFileSync(path, 'utf8'))
const file = (k) => new URL('./' + k, import.meta.url)
const original = load(file('results/blind/capture.json'))
const expected = load(file('results/blind/summary.json'))
const work = process.argv[2]
const train = load(file('results/training.json'))
const { runtime } = load(file('results/speech.json'))
assert.equal(sha(work + '/train.jsonl'), train.sha256)
for (const [path, key] of [
  ['planner.mjs', 'plannerSha256'],
  ['model.json', 'modelSha256'],
  ['speech/capture.mjs', 'captureSha256'],
]) {
  assert.equal(sha(file(path)), runtime[key])
}
const observed = load(work + '/blind/capture.json')
assert.equal(observed.input, original.input)
assert.deepEqual(observed.answers, original.answers)
const fresh = load(work + '/blind/summary.json')
for (const [kind, summary] of Object.entries(fresh)) {
  console.log(kind)
  for (const [k, s] of Object.entries(summary)) {
    const old = expected[kind][k]
    for (const key of ['n', 'offered', 'hit', 'betterThanResearch', 'worseThanResearch'])
      assert.equal(s[key], old[key])
    console.log(k, s.hit + '/' + s.n, 'offered', s.offered, 'calls', s.ms.n, 'p95 ms', s.ms.p95)
  }
}
