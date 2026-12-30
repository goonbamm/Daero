import assert from 'node:assert/strict'
import { readFileSync, writeFileSync } from 'node:fs'
import { gunzipSync } from 'node:zlib'
import { createHash } from 'node:crypto'
import { replay } from './speech.mjs'
import { fixtures } from '../parallel/speech/compare.mjs'
const path = (k) => new URL(k, import.meta.url)
const read = (k) => readFileSync(path('results/' + k))
const file = (k) => JSON.parse(read(k))
const parse = (buf) => buf.toString().trim().split('\n').map(JSON.parse)
const digest = (k) => createHash('sha256').update(readFileSync(k)).digest('hex')
const [dir, dev] = process.argv.slice(2)
const from = (k) => JSON.parse(readFileSync(dir + '/' + k, 'utf8'))
assert.equal(digest(dir + '/learning.jsonl'), file('training.json').inputSha256)
for (const m of file('training.json').models)
  assert.equal(digest(dir + '/' + m.variant + '.json'), m.sha256)
const capture = from('blind/capture.json')
assert.deepEqual(capture.answers, file('blind/capture.json').answers)
assert.equal(capture.input, file('blind/capture.json').input)
const report = await replay(fixtures(dev), gunzipSync(read('timings.jsonl.gz')).toString())
assert.deepEqual(report.report, file('speech.json'))
assert.equal(report.details, gunzipSync(read('details.jsonl.gz')).toString())
const base = parse(gunzipSync(readFileSync(path('../parallel/results/details.jsonl.gz'))))
const streams = parse(report.details)
const delta = { won: [], lost: [], both: [], neither: [] }
for (const [i, r] of streams.entries()) {
  if (!r.full) continue
  const old = base[i]
  assert.equal(r.id, old.id)
  assert.equal(r.full.stop, old.full.stop)
  assert.equal(r.full.exact, old.full.exact)
  const a = old.full.parallel.last === 'hit',
    b = r.full.selected.last === 'hit'
  delta[a ? (b ? 'both' : 'lost') : b ? 'won' : 'neither'].push(r.id)
}
writeFileSync(dir + '/speech-delta.json', JSON.stringify(delta, null, 2) + '\n')
console.log(
  'Paired manual-end streams',
  Object.fromEntries(Object.entries(delta).map(([k, v]) => [k, v.length]))
)
console.log('Frozen weights, program outputs, VM grades and queue replay verified')
