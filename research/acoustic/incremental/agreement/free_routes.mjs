// Existing open cohort. Return whole UI specs, including non-program widgets.
// The absence of an app, or producing a widget of any kind, is no success test.
import { readFileSync, writeFileSync } from 'node:fs'
import { gunzipSync } from 'node:zlib'
import assert from 'node:assert/strict'
import { createSession } from '../../../../public/session.js'
import { createBook } from '../../../../public/book.js'
import { withTransformer } from '../../../relations/bridge.js'
const [capture, out] = process.argv.slice(2)
const local = (path) => readFileSync(new URL('../context/' + path, import.meta.url))
const goals = local('data/free.jsonl')
  .toString()
  .trim()
  .split('\n')
  .map((s) => JSON.parse(s))
const earlier = JSON.parse(gunzipSync(local('results/free.json.gz'))).records
const audio = JSON.parse(readFileSync(capture))
assert.equal(audio.length, 36)
const book = createBook({})
const research = withTransformer(book)
function design(planner, updates, final) {
  const session = createSession(planner).begin({ policy: 'guarded' })
  const interim = []
  for (const h of updates) {
    const specs = session.preview(h).visible
    if (specs.length) interim.push(specs.map((x) => x.type))
  }
  const specs = session.commit(final).visible
  return { interim, specs }
}
const records = goals.map(({ id, text, target, reason }, i) => {
  const { transcript, hypotheses, sha256, partial, draft, final } = audio[i]
  assert.equal(id, audio[i].id)
  assert.equal(id, earlier[i].id)
  assert.equal(sha256, earlier[i].sha256)
  assert.equal(target, null)
  return {
    id,
    text,
    reason,
    transcript,
    agreement: { partial, draft, final },
    asrPublic: design(book, hypotheses, transcript),
    asrResearch: design(research, hypotheses, transcript),
    typedPublic: design(book, [], text),
    typedResearch: design(research, [], text),
  }
})
const counts = {}
for (const route of ['asrPublic', 'asrResearch', 'typedPublic', 'typedResearch']) {
  const n = records.filter((r) => r[route].specs.length).length
  counts[route] = {
    offered: n,
    empty: records.length - n,
    anyPreview: records.filter((r) => r[route].interim.length).length,
  }
}
counts.agreement = {
  offered: records.filter((r) => r.agreement.final).length,
  anyPreview: records.filter((r) => r.agreement.draft).length,
  anyCue: records.filter((r) => r.agreement.partial).length,
}
writeFileSync(out, JSON.stringify({ counts, records }, null, 2) + '\n', { flag: 'wx' })
console.log(JSON.stringify(counts))
