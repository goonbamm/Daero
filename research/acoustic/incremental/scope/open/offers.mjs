// Feed the frozen local planners with and without recognition or revision history.
// Only synthetic requests already present in this checkout are accepted.
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { gunzipSync } from 'node:zlib'
import { createSession } from '../../../../../public/session.js'
import { createBook } from '../../../../../public/book.js'
import { withTransformer } from '../../../../relations/bridge.js'

const local = (name) => readFileSync(new URL('../' + name, import.meta.url))
const manifest = local('data/free.jsonl')
const goals = manifest
  .toString()
  .trim()
  .split('\n')
  .map((s) => JSON.parse(s))
const archive = JSON.parse(gunzipSync(local('results/free.json.gz')))
assert.equal(createHash('sha256').update(manifest).digest('hex'), archive.manifest)
const streams = JSON.parse(readFileSync(process.argv[2]))
for (const cases of [goals, archive.records, streams]) assert.equal(cases.length, 36)
const base = createBook({})
const planners = { public: base, research: withTransformer(base) }

const records = goals.map(({ id, text, reason, target }, i) => {
  const stream = streams[i]
  const stored = archive.records[i]
  assert.equal(id, stream.id)
  assert.equal(id, stored.id)
  assert.equal(stream.sha256, stored.sha256)
  assert.equal(target, null)
  let time = 0
  for (const [at, hypothesis] of stream.updates) {
    assert(at > time && at <= stored.stop && at >= 480 && (at - 480) % 320 === 0)
    assert(hypothesis.length > 0)
    time = at
  }
  const scope = stored.runs.find((r) => r.mode === 'staged').events
  const last = scope.at(-1)
  assert(last.final && scope.every((e) => e.transcript === null))
  const proposals = { scope: last.source ? [{ type: 'program', source: last.source }] : [] }
  for (const [key, planner] of Object.entries(planners)) {
    for (const mode of ['stream', 'final', 'clean']) {
      const session = createSession(planner).begin({ policy: 'guarded' })
      if (mode === 'stream')
        for (const [, hypothesis] of stream.updates) session.preview(hypothesis)
      const value = mode === 'clean' ? text : stream.last
      proposals[key + '-' + mode] = value ? session.commit(value).visible : []
    }
  }
  return { id, text, reason, transcript: stream.last, proposals }
})
console.log(JSON.stringify(records, null, 2))
