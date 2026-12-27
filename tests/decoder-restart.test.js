import test from 'node:test'
import assert from 'node:assert/strict'
import { resumeOffset, corpora } from '../research/purpose/decoder.js'
import { results, median } from '../research/purpose/decoder-report.js'
import { readFileSync } from 'node:fs'

const file = new URL('../research/results/purpose/bind4-extra.jsonl', import.meta.url)
const raw = readFileSync(file, 'utf8')
const [meta, pair] = raw.split('\n').slice(0, 2).map(JSON.parse)
const serialize = (row) => JSON.stringify(meta) + '\n' + JSON.stringify(row) + '\n'
test('resume only completed matching pairs, never suppress a failure', () => {
  const next = structuredClone(meta)
  next.warmMs = 12
  next.ready.restored++
  assert.equal(resumeOffset(serialize(pair), next, corpora.extra), 1)
  assert.equal(resumeOffset(raw, next, corpora.extra), 8)
  assert.throws(() => resumeOffset(raw.trimEnd(), next, corpora.extra))
  assert.throws(() => resumeOffset(raw, { ...next, threads: 7 }, corpora.extra))
  assert.throws(() =>
    resumeOffset(raw, { ...next, ready: { ...next.ready, greedyCheck: false } }, corpora.extra)
  )
  assert.throws(() => resumeOffset(serialize({ ...pair, request: 'changed' }), next, corpora.extra))
  assert.throws(() => resumeOffset(serialize({ ...pair, compact: null }), next, corpora.extra))
  assert.throws(() => resumeOffset(serialize(pair), next, corpora.classic))
})

test('replay every implicit and full emission on the eight published requests', async () => {
  const { rows } = await results(file)
  const pass = (key) => rows.filter((r) => !r.failed[key]).map((r) => r.id)
  assert.deepEqual(pass('compact'), ['x01', 'x02', 'x03', 'x06', 'x08'])
  assert.deepEqual(pass('full'), ['x08'])
  assert.equal(rows.filter((r) => r.compact.program.parts).length, 1)
  assert.equal(median(rows.map((r) => r.compact.elapsed)).toFixed(1), '3775.1')
})
